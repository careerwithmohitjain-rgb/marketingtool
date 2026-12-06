import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  checkDailySendingLimit,
  evaluateRecipientEligibility,
  incrementDailySentCounter,
  matchesSegmentRules,
  SegmentFilterRules,
} from "@/lib/compliance";
import { APP_CONFIG } from "@/lib/config";
import { deductWorkspaceCredits } from "@/lib/credits";
import { getWhatsAppQueue } from "@/lib/queues";
import { renderWhatsAppPreview } from "@/lib/whatsapp-cloud";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";
import { Prisma } from "@prisma/client";

const createCampaignSchema = z.object({
  name: z.string().min(2).max(120),
  templateId: z.string(),
  segmentId: z.string().optional().nullable(),
  variableMapping: z.record(z.string()).default({}),
  headerMediaUrl: z.string().url().optional().nullable().or(z.literal("")),
  sendNow: z.boolean().default(true),
  scheduledAt: z.string().optional().nullable(),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const campaigns = await prisma.whatsAppCampaign.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: {
      template: { select: { name: true, language: true, status: true } },
      segment: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ campaigns });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const template = await prisma.whatsAppTemplate.findFirst({
    where: { id: parsed.data.templateId, workspaceId: ctx.workspace.id },
  });
  if (!template) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }
  if (template.status !== "APPROVED") {
    return NextResponse.json(
      { error: "Only APPROVED WhatsApp templates can be used in campaigns" },
      { status: 400 }
    );
  }

  const config = await prisma.whatsAppConfig.findUnique({
    where: { workspaceId: ctx.workspace.id },
  });
  if (!config) {
    return NextResponse.json(
      { error: "Please connect a WhatsApp Business number in Settings first" },
      { status: 400 }
    );
  }

  // Resolve contacts & filter by segment + compliance (consent + suppression)
  const [contacts, suppressions, segment] = await Promise.all([
    prisma.contact.findMany({
      where: { workspaceId: ctx.workspace.id },
      include: { consents: true },
    }),
    prisma.suppressionEntry.findMany({
      where: { workspaceId: ctx.workspace.id },
    }),
    parsed.data.segmentId
      ? prisma.segment.findFirst({
          where: { id: parsed.data.segmentId, workspaceId: ctx.workspace.id },
        })
      : Promise.resolve(null),
  ]);

  const segmentContacts = segment
    ? contacts.filter((c) =>
        matchesSegmentRules(c, (segment.filterRules as SegmentFilterRules) || {})
      )
    : contacts;

  const eligibility = evaluateRecipientEligibility(
    segmentContacts.map((c) => ({
      ...c,
      customFields: (c.customFields as Record<string, unknown>) || {},
    })),
    suppressions,
    "WHATSAPP"
  );

  if (eligibility.eligible.length === 0) {
    return NextResponse.json(
      {
        error:
          "No eligible recipients found. Contacts must have recorded WHATSAPP consent and must not be on the suppression list.",
        eligibilitySummary: {
          skippedNoConsent: eligibility.skippedNoConsent,
          skippedSuppressed: eligibility.skippedSuppressed,
          skippedMissingAddress: eligibility.skippedMissingAddress,
        },
      },
      { status: 400 }
    );
  }

  // Enforce daily sending limits (new account reputation guardrail)
  const dailyCheck = await checkDailySendingLimit(
    ctx.workspace.id,
    "WHATSAPP",
    eligibility.eligible.length
  );
  if (!dailyCheck.allowed) {
    return NextResponse.json(
      {
        error: `Daily WhatsApp limit exceeded (${dailyCheck.sentToday}/${dailyCheck.limit} sent today, ${dailyCheck.remaining} remaining).`,
      },
      { status: 429 }
    );
  }

  // Enforce credit balance
  const totalCreditCost = eligibility.eligible.length * APP_CONFIG.whatsappCreditCost;
  if (ctx.workspace.creditBalance < totalCreditCost) {
    return NextResponse.json(
      {
        error: `Insufficient credits. Need ${totalCreditCost} credits (${APP_CONFIG.whatsappCreditCost} per WhatsApp message), available ${ctx.workspace.creditBalance}.`,
      },
      { status: 402 }
    );
  }

  const scheduledDate =
    !parsed.data.sendNow && parsed.data.scheduledAt
      ? new Date(parsed.data.scheduledAt)
      : null;

  if (scheduledDate && isNaN(scheduledDate.getTime())) {
    return NextResponse.json({ error: "Invalid scheduledAt date" }, { status: 400 });
  }

  const delayMs =
    scheduledDate && scheduledDate.getTime() > Date.now()
      ? scheduledDate.getTime() - Date.now()
      : 0;

  const campaignStatus = delayMs > 0 ? "SCHEDULED" : "QUEUED";

  const campaign = await prisma.whatsAppCampaign.create({
    data: {
      workspaceId: ctx.workspace.id,
      name: parsed.data.name.trim(),
      templateId: template.id,
      segmentId: segment?.id ?? null,
      variableMapping: parsed.data.variableMapping as Prisma.InputJsonValue,
      headerMediaUrl: parsed.data.headerMediaUrl || null,
      status: campaignStatus,
      scheduledAt: scheduledDate,
      startedAt: delayMs === 0 ? new Date() : null,
      totalRecipients: eligibility.eligible.length,
      createdById: ctx.user.id,
    },
  });

  await deductWorkspaceCredits({
    workspaceId: ctx.workspace.id,
    amount: totalCreditCost,
    type: "WHATSAPP_SEND",
    description: `WhatsApp campaign "${campaign.name}" (${eligibility.eligible.length} recipients)`,
    referenceId: campaign.id,
  });

  await incrementDailySentCounter(
    ctx.workspace.id,
    "WHATSAPP",
    eligibility.eligible.length
  );

  // Create message logs and enqueue BullMQ jobs
  const queue = getWhatsAppQueue();
  const jobs = [];

  for (const recipient of eligibility.eligible) {
    const { orderedParams } = renderWhatsAppPreview(
      template.bodyText,
      parsed.data.variableMapping,
      recipient
    );

    const log = await prisma.whatsAppMessageLog.create({
      data: {
        workspaceId: ctx.workspace.id,
        campaignId: campaign.id,
        contactId: recipient.id,
        phone: recipient.phone!,
        status: "QUEUED",
        variablesUsed: orderedParams as Prisma.InputJsonValue,
      },
    });

    jobs.push({
      name: `wa-${campaign.id}-${log.id}`,
      data: {
        workspaceId: ctx.workspace.id,
        campaignId: campaign.id,
        messageLogId: log.id,
        contactId: recipient.id,
        phone: recipient.phone!,
        templateName: template.name,
        languageCode: template.language,
        bodyParams: orderedParams,
        headerType: template.headerType,
        headerMediaUrl: parsed.data.headerMediaUrl || template.headerContent,
      },
      opts: delayMs > 0 ? { delay: delayMs } : undefined,
    });
  }

  try {
    await queue.addBulk(jobs);
  } catch (queueError) {
    console.warn("Redis unavailable during enqueue; jobs persisted in DB:", queueError);
  }

  await updateOnboardingStep(ctx.workspace.id, "firstCampaignSent", true);
  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "CAMPAIGN_WHATSAPP_SENT",
    resourceType: "WhatsAppCampaign",
    resourceId: campaign.id,
    details: {
      totalRecipients: eligibility.eligible.length,
      skippedNoConsent: eligibility.skippedNoConsent,
      skippedSuppressed: eligibility.skippedSuppressed,
      creditCost: totalCreditCost,
      scheduledAt: scheduledDate?.toISOString() || null,
    },
  });

  return NextResponse.json(
    {
      campaign,
      eligibilitySummary: {
        eligible: eligibility.eligible.length,
        skippedNoConsent: eligibility.skippedNoConsent,
        skippedSuppressed: eligibility.skippedSuppressed,
        skippedMissingAddress: eligibility.skippedMissingAddress,
      },
    },
    { status: 201 }
  );
}

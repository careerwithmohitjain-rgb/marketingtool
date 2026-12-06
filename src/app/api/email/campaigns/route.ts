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
import {
  buildSignedUnsubscribeUrl,
  injectEmailTracking,
  personalizeAndAppendComplianceFooter,
} from "@/lib/email-builder";
import { getEmailQueue } from "@/lib/queues";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";

const createCampaignSchema = z.object({
  name: z.string().min(2).max(120),
  subjectA: z.string().min(2).max(200),
  subjectB: z.string().max(200).optional().nullable(),
  abTestEnabled: z.boolean().default(false),
  abTestSplitPercent: z.number().int().min(10).max(90).default(50),
  previewText: z.string().max(200).optional().nullable(),
  fromName: z.string().min(2).max(100),
  fromEmail: z.string().email(),
  replyTo: z.string().email().optional().nullable().or(z.literal("")),
  templateId: z.string().optional().nullable(),
  htmlContent: z.string().min(10),
  segmentId: z.string().optional().nullable(),
  sendNow: z.boolean().default(true),
  scheduledAt: z.string().optional().nullable(),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const campaigns = await prisma.emailCampaign.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: {
      segment: { select: { name: true } },
      template: { select: { name: true } },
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

  if (parsed.data.abTestEnabled && !parsed.data.subjectB?.trim()) {
    return NextResponse.json(
      { error: "Subject B is required when A/B subject testing is enabled" },
      { status: 400 }
    );
  }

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
    "EMAIL"
  );

  if (eligibility.eligible.length === 0) {
    return NextResponse.json(
      {
        error:
          "No eligible recipients found. Contacts must have recorded EMAIL consent and not be on the suppression list.",
        eligibilitySummary: {
          skippedNoConsent: eligibility.skippedNoConsent,
          skippedSuppressed: eligibility.skippedSuppressed,
          skippedMissingAddress: eligibility.skippedMissingAddress,
        },
      },
      { status: 400 }
    );
  }

  const dailyCheck = await checkDailySendingLimit(
    ctx.workspace.id,
    "EMAIL",
    eligibility.eligible.length
  );
  if (!dailyCheck.allowed) {
    return NextResponse.json(
      {
        error: `Daily email sending limit exceeded (${dailyCheck.sentToday}/${dailyCheck.limit} sent today, ${dailyCheck.remaining} remaining).`,
      },
      { status: 429 }
    );
  }

  const totalCreditCost = eligibility.eligible.length * APP_CONFIG.emailCreditCost;
  if (ctx.workspace.creditBalance < totalCreditCost) {
    return NextResponse.json(
      {
        error: `Insufficient credits. Need ${totalCreditCost} credits, available ${ctx.workspace.creditBalance}.`,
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

  const campaign = await prisma.emailCampaign.create({
    data: {
      workspaceId: ctx.workspace.id,
      name: parsed.data.name.trim(),
      subjectA: parsed.data.subjectA.trim(),
      subjectB: parsed.data.abTestEnabled ? parsed.data.subjectB?.trim() : null,
      abTestEnabled: parsed.data.abTestEnabled,
      abTestSplitPercent: parsed.data.abTestSplitPercent,
      previewText: parsed.data.previewText || null,
      fromName: parsed.data.fromName.trim(),
      fromEmail: parsed.data.fromEmail.trim().toLowerCase(),
      replyTo: parsed.data.replyTo || null,
      templateId: parsed.data.templateId || null,
      htmlContent: parsed.data.htmlContent,
      segmentId: segment?.id ?? null,
      status: delayMs > 0 ? "SCHEDULED" : "QUEUED",
      scheduledAt: scheduledDate,
      startedAt: delayMs === 0 ? new Date() : null,
      totalRecipients: eligibility.eligible.length,
      createdById: ctx.user.id,
    },
  });

  await deductWorkspaceCredits({
    workspaceId: ctx.workspace.id,
    amount: totalCreditCost,
    type: "EMAIL_SEND",
    description: `Email campaign "${campaign.name}" (${eligibility.eligible.length} recipients)`,
    referenceId: campaign.id,
  });

  await incrementDailySentCounter(
    ctx.workspace.id,
    "EMAIL",
    eligibility.eligible.length
  );

  const queue = getEmailQueue();
  const jobs = [];
  const total = eligibility.eligible.length;
  const splitThreshold = Math.ceil((total * parsed.data.abTestSplitPercent) / 100);

  for (let i = 0; i < eligibility.eligible.length; i++) {
    const recipient = eligibility.eligible[i];
    const variant: "A" | "B" =
      parsed.data.abTestEnabled && i >= splitThreshold ? "B" : "A";
    const chosenSubject =
      variant === "B" && parsed.data.subjectB
        ? parsed.data.subjectB
        : parsed.data.subjectA;

    const log = await prisma.emailMessageLog.create({
      data: {
        workspaceId: ctx.workspace.id,
        campaignId: campaign.id,
        contactId: recipient.id,
        email: recipient.email!,
        variant,
        status: "QUEUED",
      },
    });

    const unsubscribeUrl = buildSignedUnsubscribeUrl({
      workspaceId: ctx.workspace.id,
      contactId: recipient.id,
      email: recipient.email!,
      messageLogId: log.id,
    });

    const personalized = personalizeAndAppendComplianceFooter({
      html: parsed.data.htmlContent,
      subject: chosenSubject,
      contact: recipient,
      physicalAddress: ctx.workspace.physicalAddress,
      brandName: ctx.workspace.brandName || ctx.workspace.name,
      unsubscribeUrl,
    });

    const trackedHtml = injectEmailTracking({
      html: personalized.html,
      messageLogId: log.id,
      unsubscribeUrl,
    });

    jobs.push({
      name: `email-${campaign.id}-${log.id}`,
      data: {
        workspaceId: ctx.workspace.id,
        campaignId: campaign.id,
        messageLogId: log.id,
        contactId: recipient.id,
        email: recipient.email!,
        subject: personalized.subject,
        previewText: parsed.data.previewText || null,
        fromName: parsed.data.fromName.trim(),
        fromEmail: parsed.data.fromEmail.trim().toLowerCase(),
        replyTo: parsed.data.replyTo || null,
        htmlContent: trackedHtml,
        unsubscribeUrl,
        variant,
      },
      opts: delayMs > 0 ? { delay: delayMs } : undefined,
    });
  }

  try {
    await queue.addBulk(jobs);
  } catch (queueError) {
    console.warn("Redis unavailable during enqueue; email jobs persisted in DB:", queueError);
  }

  await updateOnboardingStep(ctx.workspace.id, "firstCampaignSent", true);
  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "CAMPAIGN_EMAIL_SENT",
    resourceType: "EmailCampaign",
    resourceId: campaign.id,
    details: {
      totalRecipients: eligibility.eligible.length,
      abTestEnabled: parsed.data.abTestEnabled,
      skippedNoConsent: eligibility.skippedNoConsent,
      skippedSuppressed: eligibility.skippedSuppressed,
      creditCost: totalCreditCost,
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

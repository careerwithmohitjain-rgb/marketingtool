import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  checkDailySendingLimit,
  evaluateRecipientEligibility,
  incrementDailySentCounter,
  matchesSegmentRules,
  SegmentFilterRules,
} from "@/lib/compliance";
import { getWhatsAppQueue } from "@/lib/queues";
import { renderWhatsAppPreview } from "@/lib/whatsapp-cloud";
import { parsePastedNumbers } from "@/lib/whatsapp-audience";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";
import { normalizePhone } from "@/lib/utils";
import { Prisma } from "@prisma/client";

const customButtonSchema = z.object({
  type: z.enum(["QUICK_REPLY", "URL", "PHONE_NUMBER"]),
  text: z.string().min(1).max(25),
  url: z.string().optional(),
  phone_number: z.string().optional(),
});

const createCampaignSchema = z.object({
  name: z.string().min(2).max(120),
  audienceMode: z.enum(["segment", "paste", "upload"]).default("segment"),
  segmentId: z.string().optional().nullable(),
  rawNumbers: z.string().optional(),
  uploadedContacts: z
    .array(
      z.object({
        phone: z.string(),
        firstName: z.string().optional().default(""),
        lastName: z.string().optional().default(""),
        city: z.string().optional().nullable(),
      })
    )
    .optional(),
  attestOptIn: z.boolean().optional().default(false),
  designMode: z.enum(["template", "custom"]).default("template"),
  templateId: z.string().optional(),
  customDesign: z
    .object({
      headerType: z.enum(["NONE", "TEXT", "IMAGE", "VIDEO", "DOCUMENT"]).default("NONE"),
      headerText: z.string().optional().nullable(),
      headerMediaUrl: z.string().optional().nullable(),
      bodyText: z.string().min(3).max(1024),
      footerText: z.string().max(60).optional().nullable(),
      buttons: z.array(customButtonSchema).max(3).default([]),
    })
    .optional(),
  variableMapping: z.record(z.string()).default({}),
  headerMediaUrl: z.string().optional().nullable(),
  sendNow: z.boolean().default(true),
  scheduledAt: z.string().optional().nullable(),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const campaigns = await prisma.whatsAppCampaign.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: {
      template: {
        select: {
          name: true,
          language: true,
          status: true,
          headerType: true,
          headerContent: true,
          bodyText: true,
          buttons: true,
        },
      },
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

  // Auto-provision sandbox config if workspace hasn't connected Meta yet,
  // or load existing config so new free users can test immediately.
  let config = await prisma.whatsAppConfig.findUnique({
    where: { workspaceId: ctx.workspace.id },
  });
  if (!config) {
    config = await prisma.whatsAppConfig.create({
      data: {
        workspaceId: ctx.workspace.id,
        accessToken: "EAAG_DEMO_SANDBOX_FREE_ACCESS",
        phoneNumberId: "demo_phone_number_id",
        wabaId: "demo_waba_id",
        displayPhoneNumber: "+1 000 000 0000 (Sandbox)",
        verifiedName: ctx.workspace.brandName || ctx.workspace.name,
        messagingTier: "TIER_10K",
      },
    });
  }

  const isDemoSandbox = config.accessToken.startsWith("EAAG_DEMO_");

  // 1. Resolve template (approved template or custom campaign design)
  let template;
  if (parsed.data.designMode === "custom" && parsed.data.customDesign) {
    if (!isDemoSandbox) {
      return NextResponse.json(
        {
          error:
            "Live Meta Cloud API requires Meta-approved templates. Click 'Submit Custom Design to Meta' first (takes ~1 min to approve), or switch to Saved Templates (e.g. hello_world).",
        },
        { status: 400 }
      );
    }
    const cd = parsed.data.customDesign;
    const customName = `campaign_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    template = await prisma.whatsAppTemplate.create({
      data: {
        workspaceId: ctx.workspace.id,
        name: customName,
        category: "MARKETING",
        language: "en_US",
        status: "APPROVED",
        headerType: cd.headerType,
        headerContent:
          cd.headerType === "TEXT" ? cd.headerText || null : cd.headerMediaUrl || null,
        bodyText: cd.bodyText,
        footerText: cd.footerText || null,
        buttons: cd.buttons as Prisma.InputJsonValue,
      },
    });
  } else {
    if (!parsed.data.templateId) {
      return NextResponse.json(
        { error: "Select a template or switch to Custom Designer" },
        { status: 400 }
      );
    }
    template = await prisma.whatsAppTemplate.findFirst({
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
  }

  // 2. Resolve audience contacts in bulk (O(1) queries instead of N+1 loops!)
  let targetContactIds: string[] | null = null;
  let pasteOrUploadMeta = { invalidCount: 0, duplicateCount: 0 };

  if (parsed.data.audienceMode === "paste" || parsed.data.audienceMode === "upload") {
    if (!parsed.data.attestOptIn) {
      return NextResponse.json(
        {
          error:
            "Compliance check: confirm that all pasted/uploaded numbers opted in to receive WhatsApp updates.",
        },
        { status: 400 }
      );
    }

    let incoming: Array<{
      phone: string;
      firstName: string;
      lastName: string;
      city: string | null;
    }> = [];

    if (parsed.data.audienceMode === "paste") {
      const res = parsePastedNumbers(parsed.data.rawNumbers || "");
      incoming = res.valid;
      pasteOrUploadMeta = {
        invalidCount: res.invalid.length,
        duplicateCount: res.duplicates,
      };
    } else {
      const seen = new Set<string>();
      for (const row of parsed.data.uploadedContacts || []) {
        const phone = normalizePhone(row.phone);
        if (!phone) {
          pasteOrUploadMeta.invalidCount++;
          continue;
        }
        if (seen.has(phone)) {
          pasteOrUploadMeta.duplicateCount++;
          continue;
        }
        seen.add(phone);
        incoming.push({
          phone,
          firstName: row.firstName || "",
          lastName: row.lastName || "",
          city: row.city || null,
        });
      }
    }

    if (incoming.length === 0) {
      return NextResponse.json(
        { error: "No valid phone numbers found in pasted list or uploaded file." },
        { status: 400 }
      );
    }

    const phones = incoming.map((i) => i.phone);
    const existingContacts = await prisma.contact.findMany({
      where: { workspaceId: ctx.workspace.id, phone: { in: phones } },
      include: { consents: { where: { channel: "WHATSAPP" } } },
    });

    const byPhone = new Map(existingContacts.map((c) => [c.phone!, c]));
    const newContactRows: Prisma.ContactCreateManyInput[] = [];
    const newIds: string[] = [];

    for (const item of incoming) {
      if (!byPhone.has(item.phone)) {
        const id = `c_${crypto.randomBytes(10).toString("hex")}`;
        newIds.push(id);
        newContactRows.push({
          id,
          workspaceId: ctx.workspace.id,
          phone: item.phone,
          firstName: item.firstName,
          lastName: item.lastName,
          city: item.city,
          tags: [parsed.data.audienceMode],
        });
      }
    }

    if (newContactRows.length > 0) {
      await prisma.contact.createMany({ data: newContactRows });
    }

    const sourceTag =
      parsed.data.audienceMode === "paste"
        ? "whatsapp_campaign_paste"
        : "whatsapp_campaign_excel";

    const consentRows: Prisma.ContactConsentCreateManyInput[] = [];
    for (const id of newIds) {
      consentRows.push({
        workspaceId: ctx.workspace.id,
        contactId: id,
        channel: "WHATSAPP",
        consented: true,
        source: sourceTag,
        consentedAt: new Date(),
      });
    }
    for (const existing of existingContacts) {
      if (existing.consents.length === 0) {
        consentRows.push({
          workspaceId: ctx.workspace.id,
          contactId: existing.id,
          channel: "WHATSAPP",
          consented: true,
          source: sourceTag,
          consentedAt: new Date(),
        });
      }
    }

    if (consentRows.length > 0) {
      await prisma.contactConsent.createMany({
        data: consentRows,
        skipDuplicates: true,
      });
    }

    targetContactIds = [...existingContacts.map((c) => c.id), ...newIds];
  }

  const [contacts, suppressions, segment] = await Promise.all([
    prisma.contact.findMany({
      where: {
        workspaceId: ctx.workspace.id,
        ...(targetContactIds ? { id: { in: targetContactIds } } : {}),
      },
      include: { consents: true },
    }),
    prisma.suppressionEntry.findMany({
      where: { workspaceId: ctx.workspace.id },
    }),
    !targetContactIds && parsed.data.segmentId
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
          "No eligible recipients found. Contacts must have recorded WHATSAPP consent and must not be suppressed.",
        eligibilitySummary: {
          skippedNoConsent: eligibility.skippedNoConsent,
          skippedSuppressed: eligibility.skippedSuppressed,
          skippedMissingAddress: eligibility.skippedMissingAddress,
        },
      },
      { status: 400 }
    );
  }

  // Enforce daily sending limit (100% free — zero credit deductions or paywalls!)
  const dailyCheck = await checkDailySendingLimit(
    ctx.workspace.id,
    "WHATSAPP",
    eligibility.eligible.length
  );
  if (!dailyCheck.allowed) {
    return NextResponse.json(
      {
        error: `Daily WhatsApp limit reached (${dailyCheck.sentToday}/${dailyCheck.limit} sent today, ${dailyCheck.remaining} remaining).`,
      },
      { status: 429 }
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

  const resolvedMediaUrl =
    parsed.data.headerMediaUrl ||
    parsed.data.customDesign?.headerMediaUrl ||
    (template.headerType !== "TEXT" ? template.headerContent : null) ||
    null;

  const campaign = await prisma.whatsAppCampaign.create({
    data: {
      workspaceId: ctx.workspace.id,
      name: parsed.data.name.trim(),
      templateId: template.id,
      segmentId: segment?.id ?? null,
      variableMapping: parsed.data.variableMapping as Prisma.InputJsonValue,
      headerMediaUrl: resolvedMediaUrl,
      status: delayMs > 0 ? "SCHEDULED" : isDemoSandbox ? "COMPLETED" : "QUEUED",
      scheduledAt: scheduledDate,
      startedAt: delayMs === 0 ? new Date() : null,
      completedAt: delayMs === 0 && isDemoSandbox ? new Date() : null,
      totalRecipients: eligibility.eligible.length,
      sentCount: delayMs === 0 && isDemoSandbox ? eligibility.eligible.length : 0,
      deliveredCount: delayMs === 0 && isDemoSandbox ? eligibility.eligible.length : 0,
      createdById: ctx.user.id,
    },
  });

  // Bulk-insert message logs in 1 query for maximum speed
  const now = new Date();
  const logRows: Prisma.WhatsAppMessageLogCreateManyInput[] = [];
  const jobs: Array<{
    name: string;
    data: {
      workspaceId: string;
      campaignId: string;
      messageLogId: string;
      contactId: string;
      phone: string;
      templateName: string;
      languageCode: string;
      bodyParams: string[];
      headerType: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
      headerMediaUrl: string | null;
    };
    opts?: { delay: number };
  }> = [];

  for (const recipient of eligibility.eligible) {
    const { orderedParams } = renderWhatsAppPreview(
      template.bodyText,
      parsed.data.variableMapping,
      recipient
    );

    const logId = `wl_${crypto.randomBytes(10).toString("hex")}`;
    logRows.push({
      id: logId,
      workspaceId: ctx.workspace.id,
      campaignId: campaign.id,
      contactId: recipient.id,
      phone: recipient.phone!,
      status: delayMs === 0 && isDemoSandbox ? "DELIVERED" : "QUEUED",
      sentAt: delayMs === 0 && isDemoSandbox ? now : null,
      deliveredAt: delayMs === 0 && isDemoSandbox ? now : null,
      variablesUsed: orderedParams as Prisma.InputJsonValue,
    });

    if (!isDemoSandbox || delayMs > 0) {
      jobs.push({
        name: `wa-${campaign.id}-${logId}`,
        data: {
          workspaceId: ctx.workspace.id,
          campaignId: campaign.id,
          messageLogId: logId,
          contactId: recipient.id,
          phone: recipient.phone!,
          templateName: template.name,
          languageCode: template.language,
          bodyParams: orderedParams,
          headerType: template.headerType,
          headerMediaUrl: resolvedMediaUrl,
        },
        opts: delayMs > 0 ? { delay: delayMs } : undefined,
      });
    }
  }

  await prisma.whatsAppMessageLog.createMany({ data: logRows });

  if (jobs.length > 0) {
    try {
      const queue = getWhatsAppQueue();
      await queue.addBulk(jobs);
    } catch (queueError) {
      console.warn("Redis unavailable during enqueue; jobs persisted in DB:", queueError);
    }
  }

  // Non-blocking background bookkeeping for faster HTTP response
  void incrementDailySentCounter(
    ctx.workspace.id,
    "WHATSAPP",
    eligibility.eligible.length
  );
  void updateOnboardingStep(ctx.workspace.id, "firstCampaignSent", true);
  void recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "CAMPAIGN_WHATSAPP_SENT",
    resourceType: "WhatsAppCampaign",
    resourceId: campaign.id,
    details: {
      audienceMode: parsed.data.audienceMode,
      totalRecipients: eligibility.eligible.length,
      skippedNoConsent: eligibility.skippedNoConsent,
      skippedSuppressed: eligibility.skippedSuppressed,
      ...pasteOrUploadMeta,
      demoSandboxMode: isDemoSandbox,
    },
  });

  return NextResponse.json(
    {
      campaign,
      demoSandboxMode: isDemoSandbox,
      eligibilitySummary: {
        eligible: eligibility.eligible.length,
        skippedNoConsent: eligibility.skippedNoConsent,
        skippedSuppressed: eligibility.skippedSuppressed,
        skippedMissingAddress: eligibility.skippedMissingAddress,
        ...pasteOrUploadMeta,
      },
    },
    { status: 201 }
  );
}

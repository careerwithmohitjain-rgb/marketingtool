import { Channel, Prisma, SuppressionChannel, SuppressionReason } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeEmail, normalizePhone } from "@/lib/utils";
import { OPT_OUT_KEYWORDS } from "@/lib/config";

export interface EligibilityContact {
  id: string;
  email: string | null;
  phone: string | null;
  firstName: string;
  lastName: string;
  city: string | null;
  country: string | null;
  tags: string[];
  customFields: Record<string, unknown>;
  consents: Array<{
    channel: Channel;
    consented: boolean;
    source: string;
    consentedAt: Date;
    revokedAt: Date | null;
  }>;
}

export interface SuppressionRecord {
  channel: SuppressionChannel;
  value: string;
  reason: SuppressionReason;
}

export interface EligibilityResult {
  eligible: EligibilityContact[];
  skippedNoConsent: number;
  skippedSuppressed: number;
  skippedMissingAddress: number;
}

/**
 * Pure compliance filter used both at campaign creation/launch and inside queue workers.
 * Never allows sending to contacts without explicit channel consent or on the suppression list.
 */
export function evaluateRecipientEligibility(
  contacts: EligibilityContact[],
  suppressions: SuppressionRecord[],
  channel: Channel
): EligibilityResult {
  const suppressedValues = new Set<string>();
  for (const s of suppressions) {
    if (s.channel === "ALL" || s.channel === channel) {
      suppressedValues.add(s.value.trim().toLowerCase());
    }
  }

  const eligible: EligibilityContact[] = [];
  let skippedNoConsent = 0;
  let skippedSuppressed = 0;
  let skippedMissingAddress = 0;

  for (const contact of contacts) {
    const targetIdentifier =
      channel === "EMAIL"
        ? normalizeEmail(contact.email)
        : normalizePhone(contact.phone);

    if (!targetIdentifier) {
      skippedMissingAddress++;
      continue;
    }

    if (suppressedValues.has(targetIdentifier.toLowerCase())) {
      skippedSuppressed++;
      continue;
    }

    const consent = contact.consents.find((c) => c.channel === channel);
    const hasValidConsent = Boolean(
      consent &&
        consent.consented &&
        !consent.revokedAt &&
        consent.source &&
        consent.source.trim().length > 0 &&
        consent.consentedAt
    );

    if (!hasValidConsent) {
      skippedNoConsent++;
      continue;
    }

    eligible.push(contact);
  }

  return {
    eligible,
    skippedNoConsent,
    skippedSuppressed,
    skippedMissingAddress,
  };
}

export function isOptOutKeyword(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[^a-z-]/g, "");
  return OPT_OUT_KEYWORDS.has(cleaned);
}

export async function addToSuppressionList(params: {
  workspaceId: string;
  channel: SuppressionChannel;
  value: string;
  reason: SuppressionReason;
  source?: string;
}) {
  const normalized =
    params.channel === "EMAIL"
      ? normalizeEmail(params.value) || params.value.trim().toLowerCase()
      : params.channel === "WHATSAPP"
        ? normalizePhone(params.value) || params.value.trim()
        : params.value.trim().toLowerCase();

  const entry = await prisma.suppressionEntry.upsert({
    where: {
      workspaceId_channel_value: {
        workspaceId: params.workspaceId,
        channel: params.channel,
        value: normalized,
      },
    },
    update: {
      reason: params.reason,
      source: params.source ?? undefined,
    },
    create: {
      workspaceId: params.workspaceId,
      channel: params.channel,
      value: normalized,
      reason: params.reason,
      source: params.source ?? null,
    },
  });

  // Also revoke matching contact consent records
  const channelsToRevoke: Channel[] =
    params.channel === "ALL"
      ? ["EMAIL", "WHATSAPP"]
      : [params.channel as Channel];

  const matchingContacts = await prisma.contact.findMany({
    where: {
      workspaceId: params.workspaceId,
      OR: [{ email: normalized }, { phone: normalized }],
    },
    select: { id: true },
  });

  if (matchingContacts.length > 0) {
    await prisma.contactConsent.updateMany({
      where: {
        workspaceId: params.workspaceId,
        contactId: { in: matchingContacts.map((c) => c.id) },
        channel: { in: channelsToRevoke },
      },
      data: {
        consented: false,
        revokedAt: new Date(),
      },
    });
  }

  return entry;
}

export async function isContactSuppressed(
  workspaceId: string,
  channel: Channel,
  identifier: string
): Promise<boolean> {
  const normalized =
    channel === "EMAIL"
      ? normalizeEmail(identifier) || identifier.trim().toLowerCase()
      : normalizePhone(identifier) || identifier.trim();

  const hit = await prisma.suppressionEntry.findFirst({
    where: {
      workspaceId,
      value: normalized,
      channel: { in: [channel as SuppressionChannel, "ALL"] },
    },
  });
  return Boolean(hit);
}

export async function checkDailySendingLimit(
  workspaceId: string,
  channel: Channel,
  requestedCount: number
): Promise<{
  allowed: boolean;
  remaining: number;
  limit: number;
  sentToday: number;
  resetPerformed: boolean;
}> {
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
  });
  if (!ws) {
    throw new Error("Workspace not found");
  }

  const now = new Date();
  const lastReset = new Date(ws.lastLimitResetAt);
  const isNewUtcDay =
    now.getUTCFullYear() !== lastReset.getUTCFullYear() ||
    now.getUTCMonth() !== lastReset.getUTCMonth() ||
    now.getUTCDate() !== lastReset.getUTCDate();

  let whatsappSentToday = ws.whatsappSentToday;
  let emailSentToday = ws.emailSentToday;

  if (isNewUtcDay) {
    whatsappSentToday = 0;
    emailSentToday = 0;
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        whatsappSentToday: 0,
        emailSentToday: 0,
        lastLimitResetAt: now,
      },
    });
  }

  const limit = channel === "WHATSAPP" ? ws.dailyWhatsAppLimit : ws.dailyEmailLimit;
  const sentToday = channel === "WHATSAPP" ? whatsappSentToday : emailSentToday;
  const remaining = Math.max(0, limit - sentToday);

  return {
    allowed: sentToday + requestedCount <= limit,
    remaining,
    limit,
    sentToday,
    resetPerformed: isNewUtcDay,
  };
}

export async function incrementDailySentCounter(
  workspaceId: string,
  channel: Channel,
  count = 1
) {
  await prisma.workspace.update({
    where: { id: workspaceId },
    data:
      channel === "WHATSAPP"
        ? { whatsappSentToday: { increment: count } }
        : { emailSentToday: { increment: count } },
  });
}

export interface SegmentFilterRules {
  tags?: string[];
  city?: string;
  country?: string;
  search?: string;
  customFieldKey?: string;
  customFieldValue?: string;
}

export function matchesSegmentRules(
  contact: {
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    country: string | null;
    tags: string[];
    customFields: Prisma.JsonValue;
  },
  rules: SegmentFilterRules
): boolean {
  if (rules.tags && rules.tags.length > 0) {
    const contactTagsLower = new Set(contact.tags.map((t) => t.toLowerCase()));
    const hasAllOrAny = rules.tags.some((t) => contactTagsLower.has(t.toLowerCase()));
    if (!hasAllOrAny) return false;
  }

  if (rules.city && rules.city.trim()) {
    if (!contact.city || contact.city.toLowerCase() !== rules.city.trim().toLowerCase()) {
      return false;
    }
  }

  if (rules.country && rules.country.trim()) {
    if (
      !contact.country ||
      contact.country.toLowerCase() !== rules.country.trim().toLowerCase()
    ) {
      return false;
    }
  }

  if (rules.customFieldKey && rules.customFieldValue) {
    const cf = (contact.customFields as Record<string, unknown>) || {};
    const val = cf[rules.customFieldKey];
    if (
      val === undefined ||
      val === null ||
      String(val).toLowerCase() !== rules.customFieldValue.toLowerCase()
    ) {
      return false;
    }
  }

  if (rules.search && rules.search.trim()) {
    const q = rules.search.trim().toLowerCase();
    const hay = `${contact.firstName} ${contact.lastName} ${contact.email || ""} ${contact.phone || ""} ${contact.city || ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }

  return true;
}

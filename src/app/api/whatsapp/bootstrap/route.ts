import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  evaluateRecipientEligibility,
  matchesSegmentRules,
  SegmentFilterRules,
} from "@/lib/compliance";

/**
 * Unified single-round-trip bootstrap endpoint for the WhatsApp Studio.
 * Replaces 6 separate authenticated API calls with one fast parallel DB batch.
 */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status");
  const wsId = ctx.workspace.id;

  const [
    templates,
    campaigns,
    segments,
    contacts,
    suppressions,
    leads,
    inboxMessages,
    config,
  ] = await Promise.all([
    prisma.whatsAppTemplate.findMany({
      where: { workspaceId: wsId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.whatsAppCampaign.findMany({
      where: { workspaceId: wsId },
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
        messageLogs: {
          where: { status: "FAILED" },
          select: { errorMessage: true },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.segment.findMany({
      where: { workspaceId: wsId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.contact.findMany({
      where: { workspaceId: wsId },
      include: { consents: true },
      take: 2000,
    }),
    prisma.suppressionEntry.findMany({
      where: { workspaceId: wsId },
    }),
    prisma.whatsAppLead.findMany({
      where: {
        workspaceId: wsId,
        ...(statusFilter ? { status: statusFilter as never } : {}),
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
      orderBy: { lastInteractedAt: "desc" },
      take: 250,
    }),
    prisma.whatsAppInboxMessage.findMany({
      where: { workspaceId: wsId },
      include: {
        contact: {
          select: { id: true, firstName: true, lastName: true, email: true, city: true },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 300,
    }),
    prisma.whatsAppConfig.findUnique({
      where: { workspaceId: wsId },
      select: {
        id: true,
        phoneNumberId: true,
        wabaId: true,
        displayPhoneNumber: true,
        verifiedName: true,
        messagingTier: true,
        webhookVerified: true,
      },
    }),
  ]);

  // Enrich segments with WhatsApp eligible count
  const enrichedSegments = segments.map((seg) => {
    const rules = (seg.filterRules as SegmentFilterRules) || {};
    const matched = contacts
      .filter((c) => matchesSegmentRules(c, rules))
      .map((c) => ({
        ...c,
        customFields: (c.customFields as Record<string, unknown>) || {},
      }));
    const waEligible = evaluateRecipientEligibility(
      matched,
      suppressions,
      "WHATSAPP"
    ).eligible.length;
    return {
      ...seg,
      whatsappEligibleCount: waEligible,
    };
  });

  // Compute funnel & lead stages
  const funnel = campaigns.reduce(
    (acc, c) => {
      acc.targeted += c.totalRecipients;
      acc.sent += c.sentCount;
      acc.delivered += c.deliveredCount;
      acc.read += c.readCount;
      acc.clicked += c.clickedCount;
      acc.replied += c.repliedCount;
      acc.optedOut += c.optedOutCount;
      return acc;
    },
    { targeted: 0, sent: 0, delivered: 0, read: 0, clicked: 0, replied: 0, optedOut: 0 }
  );

  const stageCounts = {
    total: leads.length,
    newCount: leads.filter((l) => l.status === "NEW").length,
    interestedCount: leads.filter((l) => l.status === "INTERESTED").length,
    qualifiedCount: leads.filter((l) => l.status === "QUALIFIED").length,
    convertedCount: leads.filter((l) => l.status === "CONVERTED").length,
    optedOutCount: leads.filter((l) => l.status === "OPTED_OUT").length,
  };

  // Group inbox messages into threads
  const threadMap = new Map<
    string,
    {
      phone: string;
      contact: (typeof inboxMessages)[number]["contact"];
      lastMessageAt: Date;
      unreadCount: number;
      optedOut: boolean;
      messages: typeof inboxMessages;
    }
  >();

  for (const msg of inboxMessages) {
    const existing = threadMap.get(msg.phone);
    if (!existing) {
      threadMap.set(msg.phone, {
        phone: msg.phone,
        contact: msg.contact,
        lastMessageAt: msg.createdAt,
        unreadCount: msg.direction === "INBOUND" && !msg.readByTeam ? 1 : 0,
        optedOut: msg.isOptOutKeyword,
        messages: [msg],
      });
    } else {
      existing.messages.push(msg);
      existing.lastMessageAt = msg.createdAt;
      if (msg.direction === "INBOUND" && !msg.readByTeam) existing.unreadCount++;
      if (msg.isOptOutKeyword) existing.optedOut = true;
      if (!existing.contact && msg.contact) existing.contact = msg.contact;
    }
  }

  const threads = Array.from(threadMap.values()).sort(
    (a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime()
  );

  return NextResponse.json({
    templates,
    campaigns,
    segments: enrichedSegments,
    leads,
    funnel,
    stageCounts,
    threads,
    config,
  });
}

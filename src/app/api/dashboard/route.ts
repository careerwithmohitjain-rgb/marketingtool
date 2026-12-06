import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [
    waCampaigns,
    emailCampaigns,
    totalContacts,
    suppressedCount,
    waConfig,
    verifiedDomains,
  ] = await Promise.all([
    prisma.whatsAppCampaign.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.emailCampaign.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.contact.count({ where: { workspaceId: ctx.workspace.id } }),
    prisma.suppressionEntry.count({ where: { workspaceId: ctx.workspace.id } }),
    prisma.whatsAppConfig.findUnique({
      where: { workspaceId: ctx.workspace.id },
      select: { id: true, displayPhoneNumber: true, messagingTier: true },
    }),
    prisma.emailDomain.count({
      where: { workspaceId: ctx.workspace.id, status: "VERIFIED" },
    }),
  ]);

  const waStats = waCampaigns.reduce(
    (acc, c) => {
      acc.sent += c.sentCount;
      acc.delivered += c.deliveredCount;
      acc.read += c.readCount;
      acc.failed += c.failedCount;
      acc.optedOut += c.optedOutCount;
      return acc;
    },
    { sent: 0, delivered: 0, read: 0, failed: 0, optedOut: 0 }
  );

  const emailStats = emailCampaigns.reduce(
    (acc, c) => {
      acc.sent += c.sentCount;
      acc.delivered += c.deliveredCount || c.sentCount - c.bounceCount;
      acc.read += c.uniqueOpenCount;
      acc.failed += c.failedCount + c.bounceCount;
      acc.optedOut += c.unsubscribeCount + c.complaintCount;
      return acc;
    },
    { sent: 0, delivered: 0, read: 0, failed: 0, optedOut: 0 }
  );

  const combined = {
    sent: waStats.sent + emailStats.sent,
    delivered: waStats.delivered + emailStats.delivered,
    read: waStats.read + emailStats.read,
    failed: waStats.failed + emailStats.failed,
    optedOut: waStats.optedOut + emailStats.optedOut,
  };

  const recentCampaigns = [
    ...waCampaigns.map((c) => ({
      id: c.id,
      channel: "WHATSAPP" as const,
      name: c.name,
      status: c.status,
      sent: c.sentCount,
      delivered: c.deliveredCount,
      engaged: c.readCount,
      failed: c.failedCount,
      optedOut: c.optedOutCount,
      createdAt: c.createdAt,
    })),
    ...emailCampaigns.map((c) => ({
      id: c.id,
      channel: "EMAIL" as const,
      name: c.name,
      status: c.status,
      sent: c.sentCount,
      delivered: c.deliveredCount || Math.max(0, c.sentCount - c.bounceCount),
      engaged: c.uniqueOpenCount,
      failed: c.failedCount + c.bounceCount,
      optedOut: c.unsubscribeCount + c.complaintCount,
      createdAt: c.createdAt,
    })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 10);

  return NextResponse.json({
    workspace: ctx.workspace,
    combined,
    whatsapp: waStats,
    email: emailStats,
    totalContacts,
    suppressedCount,
    onboarding: {
      whatsappConnected: Boolean(waConfig) || Boolean(ctx.workspace.onboardingSteps.whatsappConnected),
      domainVerified: verifiedDomains > 0 || Boolean(ctx.workspace.onboardingSteps.domainVerified),
      contactsImported: totalContacts > 0 || Boolean(ctx.workspace.onboardingSteps.contactsImported),
      firstCampaignSent:
        waCampaigns.length + emailCampaigns.length > 0 ||
        Boolean(ctx.workspace.onboardingSteps.firstCampaignSent),
    },
    recentCampaigns,
  });
}

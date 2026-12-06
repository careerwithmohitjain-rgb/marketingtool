import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const wsId = ctx.workspace.id;

  const [waCampaigns, totalContacts, suppressedCount, leadsCount, waConfig] =
    await Promise.all([
      prisma.whatsAppCampaign.findMany({
        where: { workspaceId: wsId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.contact.count({ where: { workspaceId: wsId } }),
      prisma.suppressionEntry.count({ where: { workspaceId: wsId } }),
      prisma.whatsAppLead.count({ where: { workspaceId: wsId } }),
      prisma.whatsAppConfig.findUnique({
        where: { workspaceId: wsId },
        select: { id: true, displayPhoneNumber: true, messagingTier: true },
      }),
    ]);

  const stats = waCampaigns.reduce(
    (acc, c) => {
      acc.sent += c.sentCount;
      acc.delivered += c.deliveredCount;
      acc.read += c.readCount;
      acc.clicked += c.clickedCount;
      acc.replied += c.repliedCount;
      acc.failed += c.failedCount;
      acc.optedOut += c.optedOutCount;
      return acc;
    },
    {
      sent: 0,
      delivered: 0,
      read: 0,
      clicked: 0,
      replied: 0,
      failed: 0,
      optedOut: 0,
    }
  );

  return NextResponse.json({
    workspace: ctx.workspace,
    stats,
    totalContacts,
    suppressedCount,
    leadsCount,
    onboarding: {
      whatsappConnected:
        Boolean(waConfig) || Boolean(ctx.workspace.onboardingSteps.whatsappConnected),
      contactsImported:
        totalContacts > 0 || Boolean(ctx.workspace.onboardingSteps.contactsImported),
      firstCampaignSent:
        waCampaigns.length > 0 || Boolean(ctx.workspace.onboardingSteps.firstCampaignSent),
    },
    recentCampaigns: waCampaigns.slice(0, 10).map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      sent: c.sentCount,
      delivered: c.deliveredCount,
      read: c.readCount,
      clicked: c.clickedCount,
      leads: c.leadsCount,
      failed: c.failedCount,
      optedOut: c.optedOutCount,
      createdAt: c.createdAt,
    })),
  });
}

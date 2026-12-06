import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const campaign = await prisma.emailCampaign.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
    include: {
      segment: true,
      template: true,
      messageLogs: {
        include: {
          contact: { select: { firstName: true, lastName: true, city: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      },
    },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Compute A/B variant comparison
  const logsA = campaign.messageLogs.filter((l) => l.variant === "A");
  const logsB = campaign.messageLogs.filter((l) => l.variant === "B");

  return NextResponse.json({
    campaign,
    abBreakdown: {
      A: {
        total: logsA.length,
        opens: logsA.filter((l) => l.openCount > 0).length,
        clicks: logsA.filter((l) => l.clickCount > 0).length,
      },
      B: {
        total: logsB.length,
        opens: logsB.filter((l) => l.openCount > 0).length,
        clicks: logsB.filter((l) => l.clickCount > 0).length,
      },
    },
  });
}

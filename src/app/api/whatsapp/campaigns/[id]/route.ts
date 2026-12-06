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

  const campaign = await prisma.whatsAppCampaign.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
    include: {
      template: true,
      segment: true,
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

  return NextResponse.json({ campaign });
}

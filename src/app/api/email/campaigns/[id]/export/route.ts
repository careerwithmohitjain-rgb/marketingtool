import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { escapeCsvCell } from "@/lib/utils";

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
      messageLogs: {
        include: {
          contact: { select: { firstName: true, lastName: true, city: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const headers = [
    "Contact Name",
    "Email",
    "Variant",
    "Status",
    "Open Count",
    "Click Count",
    "Sent At",
    "Opened At",
    "Clicked At",
    "Bounced At",
    "Unsubscribed At",
    "Error Message",
  ];

  const rows = campaign.messageLogs.map((log) => [
    `${log.contact.firstName} ${log.contact.lastName}`.trim(),
    log.email,
    log.variant,
    log.status,
    log.openCount,
    log.clickCount,
    log.sentAt?.toISOString() || "",
    log.openedAt?.toISOString() || "",
    log.clickedAt?.toISOString() || "",
    log.bouncedAt?.toISOString() || "",
    log.unsubscribedAt?.toISOString() || "",
    log.errorMessage || "",
  ]);

  const csv = [headers, ...rows]
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="email-campaign-${campaign.id}.csv"`,
    },
  });
}

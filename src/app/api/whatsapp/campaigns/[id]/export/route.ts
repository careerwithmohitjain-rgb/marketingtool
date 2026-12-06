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

  const campaign = await prisma.whatsAppCampaign.findFirst({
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
    "Phone",
    "City",
    "Status",
    "Meta Message ID",
    "Sent At",
    "Delivered At",
    "Read At",
    "Failed At",
    "Error Message",
  ];

  const rows = campaign.messageLogs.map((log) => [
    `${log.contact.firstName} ${log.contact.lastName}`.trim(),
    log.phone,
    log.contact.city || "",
    log.status,
    log.metaMessageId || "",
    log.sentAt?.toISOString() || "",
    log.deliveredAt?.toISOString() || "",
    log.readAt?.toISOString() || "",
    log.failedAt?.toISOString() || "",
    log.errorMessage || "",
  ]);

  const csv = [headers, ...rows]
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="whatsapp-campaign-${campaign.id}.csv"`,
    },
  });
}

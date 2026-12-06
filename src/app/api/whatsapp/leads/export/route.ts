import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { escapeCsvCell } from "@/lib/utils";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const leads = await prisma.whatsAppLead.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: { campaign: { select: { name: true } } },
    orderBy: { lastInteractedAt: "desc" },
  });

  const headers = [
    "Name",
    "Phone",
    "Status",
    "Score",
    "Source Campaign",
    "Interaction Type",
    "Button Clicked",
    "Last Message",
    "Notes",
    "Last Interacted At",
  ];

  const rows = leads.map((l) => [
    l.name,
    l.phone,
    l.status,
    l.score,
    l.campaign?.name || "",
    l.interactionType,
    l.buttonClicked || "",
    l.lastMessage || "",
    l.notes || "",
    l.lastInteractedAt.toISOString(),
  ]);

  const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="whatsapp-leads.csv"`,
    },
  });
}

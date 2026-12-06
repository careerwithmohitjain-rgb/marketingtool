import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { addToSuppressionList } from "@/lib/compliance";
import { recordAuditLog } from "@/lib/audit";

const createSuppressionSchema = z.object({
  channel: z.enum(["WHATSAPP", "EMAIL", "ALL"]),
  value: z.string().min(3).max(200),
  reason: z
    .enum(["UNSUBSCRIBED", "STOP_KEYWORD", "BOUNCED", "SPAM_COMPLAINT", "MANUAL"])
    .default("MANUAL"),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const entries = await prisma.suppressionEntry.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ entries });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createSuppressionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const entry = await addToSuppressionList({
    workspaceId: ctx.workspace.id,
    channel: parsed.data.channel,
    value: parsed.data.value,
    reason: parsed.data.reason,
    source: `manual:${ctx.user.email}`,
  });

  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "SUPPRESSION_ADDED",
    resourceType: "SuppressionEntry",
    resourceId: entry.id,
    details: { channel: parsed.data.channel, value: entry.value, reason: entry.reason },
  });

  return NextResponse.json({ entry }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  await prisma.suppressionEntry.deleteMany({
    where: { id, workspaceId: ctx.workspace.id },
  });

  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { isContactSuppressed } from "@/lib/compliance";
import { sendWhatsAppTextReply } from "@/lib/whatsapp-cloud";
import { normalizePhone } from "@/lib/utils";

const replySchema = z.object({
  phone: z.string().min(5),
  text: z.string().min(1).max(2000),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const messages = await prisma.whatsAppInboxMessage.findMany({
    where: { workspaceId: ctx.workspace.id },
    include: {
      contact: {
        select: { id: true, firstName: true, lastName: true, email: true, city: true },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
  });

  // Group into conversation threads by phone
  const threadMap = new Map<
    string,
    {
      phone: string;
      contact: (typeof messages)[number]["contact"];
      lastMessageAt: Date;
      unreadCount: number;
      optedOut: boolean;
      messages: typeof messages;
    }
  >();

  for (const msg of messages) {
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

  return NextResponse.json({ threads });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const phone = normalizePhone(parsed.data.phone) || parsed.data.phone.trim();
  const suppressed = await isContactSuppressed(ctx.workspace.id, "WHATSAPP", phone);
  if (suppressed) {
    return NextResponse.json(
      { error: "Cannot message this contact because they have opted out / are suppressed" },
      { status: 403 }
    );
  }

  const config = await prisma.whatsAppConfig.findUnique({
    where: { workspaceId: ctx.workspace.id },
  });
  if (!config) {
    return NextResponse.json(
      { error: "WhatsApp Cloud API is not configured" },
      { status: 400 }
    );
  }

  let metaMessageId: string;
  try {
    const res = await sendWhatsAppTextReply({
      accessToken: config.accessToken,
      phoneNumberId: config.phoneNumberId,
      toPhone: phone,
      text: parsed.data.text,
    });
    metaMessageId = res.metaMessageId;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send WhatsApp reply" },
      { status: 400 }
    );
  }

  const contact = await prisma.contact.findFirst({
    where: { workspaceId: ctx.workspace.id, phone },
  });

  const saved = await prisma.whatsAppInboxMessage.create({
    data: {
      workspaceId: ctx.workspace.id,
      contactId: contact?.id ?? null,
      phone,
      direction: "OUTBOUND",
      messageType: "text",
      body: parsed.data.text,
      metaMessageId,
      readByTeam: true,
    },
  });

  await prisma.whatsAppInboxMessage.updateMany({
    where: { workspaceId: ctx.workspace.id, phone, readByTeam: false },
    data: { readByTeam: true },
  });

  return NextResponse.json({ message: saved }, { status: 201 });
}

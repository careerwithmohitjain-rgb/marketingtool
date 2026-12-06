import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { addToSuppressionList, isOptOutKeyword } from "@/lib/compliance";
import { normalizePhone } from "@/lib/utils";

const updateLeadSchema = z.object({
  id: z.string(),
  status: z.enum(["NEW", "INTERESTED", "QUALIFIED", "CONVERTED", "OPTED_OUT"]).optional(),
  notes: z.string().max(1000).optional().nullable(),
});

const simulateInteractionSchema = z.object({
  campaignId: z.string(),
  phone: z.string().min(5),
  interactionType: z.enum(["BUTTON_CLICK", "REPLY"]),
  buttonClicked: z.string().optional(),
  messageText: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status");
  const campaignFilter = searchParams.get("campaignId");

  const [leads, campaigns] = await Promise.all([
    prisma.whatsAppLead.findMany({
      where: {
        workspaceId: ctx.workspace.id,
        ...(statusFilter ? { status: statusFilter as never } : {}),
        ...(campaignFilter ? { campaignId: campaignFilter } : {}),
      },
      include: {
        campaign: { select: { id: true, name: true } },
        contact: { select: { id: true, firstName: true, lastName: true, city: true, email: true } },
      },
      orderBy: { lastInteractedAt: "desc" },
      take: 250,
    }),
    prisma.whatsAppCampaign.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "desc" },
    }),
  ]);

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

  return NextResponse.json({ leads, funnel, stageCounts });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = updateLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid lead update" }, { status: 400 });
  }

  const existing = await prisma.whatsAppLead.findFirst({
    where: { id: parsed.data.id, workspaceId: ctx.workspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const updated = await prisma.whatsAppLead.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    },
  });

  if (parsed.data.status === "OPTED_OUT") {
    await addToSuppressionList({
      workspaceId: ctx.workspace.id,
      channel: "WHATSAPP",
      value: existing.phone,
      reason: "MANUAL",
      source: `lead_crm:${ctx.user.email}`,
    });
  }

  return NextResponse.json({ lead: updated });
}

/**
 * Allows testing customer interaction & lead generation on localhost without live Meta webhook traffic.
 */
export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = simulateInteractionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const campaign = await prisma.whatsAppCampaign.findFirst({
    where: { id: parsed.data.campaignId, workspaceId: ctx.workspace.id },
  });
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const phone = normalizePhone(parsed.data.phone) || parsed.data.phone.trim();
  const text =
    parsed.data.interactionType === "BUTTON_CLICK"
      ? `Clicked button: ${parsed.data.buttonClicked || "Click Here"}`
      : parsed.data.messageText || "Yes, please share pricing details!";

  const optOut = isOptOutKeyword(parsed.data.messageText || "");

  const contact = await prisma.contact.findFirst({
    where: { workspaceId: ctx.workspace.id, phone },
  });

  await prisma.whatsAppInboxMessage.create({
    data: {
      workspaceId: ctx.workspace.id,
      contactId: contact?.id ?? null,
      phone,
      direction: "INBOUND",
      messageType: parsed.data.interactionType === "BUTTON_CLICK" ? "button" : "text",
      body: text,
      isOptOutKeyword: optOut,
      campaignId: campaign.id,
    },
  });

  if (optOut) {
    await addToSuppressionList({
      workspaceId: ctx.workspace.id,
      channel: "WHATSAPP",
      value: phone,
      reason: "STOP_KEYWORD",
      source: "simulated_interaction",
    });
  }

  const lead = await prisma.whatsAppLead.upsert({
    where: {
      workspaceId_phone: {
        workspaceId: ctx.workspace.id,
        phone,
      },
    },
    update: {
      campaignId: campaign.id,
      interactionType: parsed.data.interactionType,
      buttonClicked: parsed.data.buttonClicked || undefined,
      lastMessage: text,
      status: optOut ? "OPTED_OUT" : "INTERESTED",
      score: { increment: optOut ? 0 : 25 },
      lastInteractedAt: new Date(),
    },
    create: {
      workspaceId: ctx.workspace.id,
      campaignId: campaign.id,
      contactId: contact?.id ?? null,
      phone,
      name: contact
        ? `${contact.firstName} ${contact.lastName}`.trim() || phone
        : phone,
      interactionType: parsed.data.interactionType,
      buttonClicked: parsed.data.buttonClicked || null,
      lastMessage: text,
      status: optOut ? "OPTED_OUT" : "INTERESTED",
      score: optOut ? 0 : 35,
      lastInteractedAt: new Date(),
    },
  });

  await prisma.whatsAppCampaign.update({
    where: { id: campaign.id },
    data: {
      repliedCount: { increment: parsed.data.interactionType === "REPLY" ? 1 : 0 },
      clickedCount: { increment: parsed.data.interactionType === "BUTTON_CLICK" ? 1 : 0 },
      leadsCount: { increment: optOut ? 0 : 1 },
      optedOutCount: { increment: optOut ? 1 : 0 },
    },
  });

  return NextResponse.json({ lead }, { status: 201 });
}

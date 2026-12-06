import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addToSuppressionList, isOptOutKeyword } from "@/lib/compliance";
import { verifyMetaWebhookSignature } from "@/lib/whatsapp-cloud";
import { normalizePhone } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

/**
 * Meta WhatsApp Cloud API webhook verification challenge
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (mode === "subscribe" && token && verifyToken && token === verifyToken) {
    return new NextResponse(challenge || "", { status: 200 });
  }

  return NextResponse.json({ error: "Webhook verification failed" }, { status: 403 });
}

interface MetaWebhookBody {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        statuses?: Array<{
          id: string;
          status: "sent" | "delivered" | "read" | "failed";
          timestamp?: string;
          errors?: Array<{ code?: number; title?: string; message?: string }>;
        }>;
        messages?: Array<{
          id: string;
          from: string;
          type: string;
          text?: { body: string };
          button?: { text: string; payload?: string };
          interactive?: {
            type?: string;
            button_reply?: { id: string; title: string };
          };
        }>;
      };
    }>;
  }>;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const sig = request.headers.get("x-hub-signature-256");

  if (!verifyMetaWebhookSignature(rawBody, sig, process.env.META_APP_SECRET)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let payload: MetaWebhookBody;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (!value) continue;

      const phoneNumberId = value.metadata?.phone_number_id;
      const config = phoneNumberId
        ? await prisma.whatsAppConfig.findFirst({ where: { phoneNumberId } })
        : null;

      // 1. Handle delivery/read/failed status updates
      for (const st of value.statuses || []) {
        const log = await prisma.whatsAppMessageLog.findUnique({
          where: { metaMessageId: st.id },
        });
        if (!log) continue;

        const now = new Date();
        if (st.status === "sent" && log.status === "QUEUED") {
          await prisma.whatsAppMessageLog.update({
            where: { id: log.id },
            data: { status: "SENT", sentAt: now },
          });
          await prisma.whatsAppCampaign.update({
            where: { id: log.campaignId },
            data: { sentCount: { increment: 1 } },
          });
        } else if (st.status === "delivered" && !log.deliveredAt) {
          await prisma.whatsAppMessageLog.update({
            where: { id: log.id },
            data: { status: "DELIVERED", deliveredAt: now },
          });
          await prisma.whatsAppCampaign.update({
            where: { id: log.campaignId },
            data: { deliveredCount: { increment: 1 } },
          });
        } else if (st.status === "read" && !log.readAt) {
          await prisma.whatsAppMessageLog.update({
            where: { id: log.id },
            data: {
              status: "READ",
              deliveredAt: log.deliveredAt || now,
              readAt: now,
            },
          });
          await prisma.whatsAppCampaign.update({
            where: { id: log.campaignId },
            data: {
              readCount: { increment: 1 },
              ...(log.deliveredAt ? {} : { deliveredCount: { increment: 1 } }),
            },
          });
        } else if (st.status === "failed" && log.status !== "FAILED") {
          const errInfo = st.errors?.[0];
          await prisma.whatsAppMessageLog.update({
            where: { id: log.id },
            data: {
              status: "FAILED",
              failedAt: now,
              errorCode: errInfo?.code ? String(errInfo.code) : null,
              errorMessage: errInfo?.message || errInfo?.title || "Delivery failed",
            },
          });
          await prisma.whatsAppCampaign.update({
            where: { id: log.campaignId },
            data: { failedCount: { increment: 1 } },
          });
        }
      }

      // 2. Handle incoming messages, button clicks, lead capture & STOP opt-out keywords
      for (const msg of value.messages || []) {
        if (!config) continue;

        const normalizedPhone = normalizePhone(`+${msg.from.replace(/^\+/, "")}`) || `+${msg.from}`;
        const buttonLabel =
          msg.button?.text || msg.interactive?.button_reply?.title || null;
        const bodyText =
          msg.text?.body || buttonLabel || `[${msg.type} message]`;
        const optOut = isOptOutKeyword(bodyText);
        const isButtonClick = Boolean(buttonLabel);

        const contact = await prisma.contact.findFirst({
          where: {
            workspaceId: config.workspaceId,
            phone: normalizedPhone,
          },
        });

        const latestLog = await prisma.whatsAppMessageLog.findFirst({
          where: {
            workspaceId: config.workspaceId,
            phone: normalizedPhone,
          },
          orderBy: { createdAt: "desc" },
        });

        await prisma.whatsAppInboxMessage.upsert({
          where: { metaMessageId: msg.id },
          update: {},
          create: {
            workspaceId: config.workspaceId,
            contactId: contact?.id ?? null,
            phone: normalizedPhone,
            direction: "INBOUND",
            messageType: msg.type,
            body: bodyText,
            metaMessageId: msg.id,
            isOptOutKeyword: optOut,
            campaignId: latestLog?.campaignId ?? null,
          },
        });

        // Auto-create or update Lead record on customer interaction
        await prisma.whatsAppLead.upsert({
          where: {
            workspaceId_phone: {
              workspaceId: config.workspaceId,
              phone: normalizedPhone,
            },
          },
          update: {
            campaignId: latestLog?.campaignId ?? undefined,
            interactionType: isButtonClick ? "BUTTON_CLICK" : "REPLY",
            buttonClicked: buttonLabel || undefined,
            lastMessage: bodyText,
            status: optOut ? "OPTED_OUT" : "INTERESTED",
            score: { increment: optOut ? 0 : isButtonClick ? 20 : 30 },
            lastInteractedAt: new Date(),
          },
          create: {
            workspaceId: config.workspaceId,
            campaignId: latestLog?.campaignId ?? null,
            contactId: contact?.id ?? null,
            phone: normalizedPhone,
            name: contact
              ? `${contact.firstName} ${contact.lastName}`.trim() || normalizedPhone
              : normalizedPhone,
            interactionType: isButtonClick ? "BUTTON_CLICK" : "REPLY",
            buttonClicked: buttonLabel,
            lastMessage: bodyText,
            status: optOut ? "OPTED_OUT" : "INTERESTED",
            score: optOut ? 0 : isButtonClick ? 30 : 40,
            lastInteractedAt: new Date(),
          },
        });

        if (latestLog) {
          await prisma.whatsAppCampaign.update({
            where: { id: latestLog.campaignId },
            data: {
              repliedCount: { increment: 1 },
              ...(isButtonClick ? { clickedCount: { increment: 1 } } : {}),
              ...(optOut
                ? { optedOutCount: { increment: 1 } }
                : { leadsCount: { increment: 1 } }),
            },
          });
        }

        if (optOut) {
          await addToSuppressionList({
            workspaceId: config.workspaceId,
            channel: "WHATSAPP",
            value: normalizedPhone,
            reason: "STOP_KEYWORD",
            source: `whatsapp_reply:${msg.id}`,
          });

          await recordAuditLog({
            workspaceId: config.workspaceId,
            action: "WHATSAPP_OPT_OUT_STOP",
            resourceType: "SuppressionEntry",
            details: { phone: normalizedPhone, keyword: bodyText },
          });
        }
      }
    }
  }

  return NextResponse.json({ received: true });
}

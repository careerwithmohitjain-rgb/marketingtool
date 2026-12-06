import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addToSuppressionList } from "@/lib/compliance";
import { recordAuditLog } from "@/lib/audit";

interface GenericEmailEvent {
  eventType: "BOUNCE" | "COMPLAINT" | "DELIVERY";
  email?: string;
  providerMessageId?: string;
  reason?: string;
}

function parseProviderWebhookEvents(body: Record<string, unknown>): GenericEmailEvent[] {
  const events: GenericEmailEvent[] = [];

  // 1. AWS SES via SNS payload
  if (typeof body.Message === "string") {
    try {
      const sesMsg = JSON.parse(body.Message) as {
        eventType?: string;
        notificationType?: string;
        mail?: { messageId?: string };
        bounce?: { bouncedRecipients?: Array<{ emailAddress: string }>; bounceType?: string };
        complaint?: { complainedRecipients?: Array<{ emailAddress: string }> };
      };
      const kind = sesMsg.eventType || sesMsg.notificationType;
      const msgId = sesMsg.mail?.messageId;

      if (kind === "Bounce" && sesMsg.bounce?.bouncedRecipients) {
        for (const r of sesMsg.bounce.bouncedRecipients) {
          events.push({
            eventType: "BOUNCE",
            email: r.emailAddress,
            providerMessageId: msgId,
            reason: sesMsg.bounce.bounceType || "Hard bounce",
          });
        }
      } else if (kind === "Complaint" && sesMsg.complaint?.complainedRecipients) {
        for (const r of sesMsg.complaint.complainedRecipients) {
          events.push({
            eventType: "COMPLAINT",
            email: r.emailAddress,
            providerMessageId: msgId,
            reason: "Spam complaint",
          });
        }
      } else if (kind === "Delivery" && msgId) {
        events.push({ eventType: "DELIVERY", providerMessageId: msgId });
      }
    } catch {
      // Ignore malformed SNS message
    }
    return events;
  }

  // 2. Resend / Brevo / Direct normalized webhook payload
  if (typeof body.type === "string" && body.data && typeof body.data === "object") {
    const data = body.data as Record<string, unknown>;
    const toList = Array.isArray(data.to) ? (data.to as string[]) : [];
    const email = (data.email as string) || toList[0];
    const msgId = (data.email_id as string) || (data.messageId as string);
    if (body.type === "email.bounced" || body.type === "hard_bounce") {
      events.push({ eventType: "BOUNCE", email, providerMessageId: msgId });
    } else if (body.type === "email.complained" || body.type === "spam") {
      events.push({ eventType: "COMPLAINT", email, providerMessageId: msgId });
    } else if (body.type === "email.delivered" || body.type === "delivered") {
      events.push({ eventType: "DELIVERY", email, providerMessageId: msgId });
    }
  }

  // 3. Direct event array (SendGrid style or manual webhook test)
  if (Array.isArray(body.events)) {
    for (const item of body.events as Array<Record<string, unknown>>) {
      const ev = String(item.event || "").toLowerCase();
      const email = item.email ? String(item.email) : undefined;
      const msgId = item.providerMessageId
        ? String(item.providerMessageId)
        : item.sg_message_id
          ? String(item.sg_message_id)
          : undefined;
      if (ev === "bounce" || ev === "bounced") {
        events.push({ eventType: "BOUNCE", email, providerMessageId: msgId });
      } else if (ev === "spamreport" || ev === "complaint") {
        events.push({ eventType: "COMPLAINT", email, providerMessageId: msgId });
      } else if (ev === "delivered") {
        events.push({ eventType: "DELIVERY", email, providerMessageId: msgId });
      }
    }
  }

  return events;
}

export async function POST(request: NextRequest) {
  const secret = process.env.EMAIL_WEBHOOK_SECRET;
  const providedSecret = request.headers.get("x-webhook-secret");
  if (secret && providedSecret && secret !== providedSecret) {
    return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.json();
    body = Array.isArray(raw) ? { events: raw } : (raw as Record<string, unknown>);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  // Handle AWS SNS SubscriptionConfirmation automatically if SubscribeURL is provided
  if (body.Type === "SubscriptionConfirmation" && typeof body.SubscribeURL === "string") {
    try {
      await fetch(body.SubscribeURL);
    } catch (err) {
      console.error("SNS subscription confirm error:", err);
    }
    return NextResponse.json({ subscribed: true });
  }

  const events = parseProviderWebhookEvents(body);
  let processed = 0;

  for (const ev of events) {
    const log = ev.providerMessageId
      ? await prisma.emailMessageLog.findUnique({
          where: { providerMessageId: ev.providerMessageId },
        })
      : ev.email
        ? await prisma.emailMessageLog.findFirst({
            where: { email: ev.email.toLowerCase() },
            orderBy: { createdAt: "desc" },
          })
        : null;

    if (!log) continue;
    const targetEmail = (ev.email || log.email).toLowerCase();

    if (ev.eventType === "DELIVERY" && log.status === "SENT") {
      await prisma.emailMessageLog.update({
        where: { id: log.id },
        data: { status: "DELIVERED" },
      });
      await prisma.emailCampaign.update({
        where: { id: log.campaignId },
        data: { deliveredCount: { increment: 1 } },
      });
      processed++;
    } else if (ev.eventType === "BOUNCE" && log.status !== "BOUNCED") {
      await prisma.emailMessageLog.update({
        where: { id: log.id },
        data: {
          status: "BOUNCED",
          bouncedAt: new Date(),
          errorMessage: ev.reason || "Email bounced",
        },
      });
      await prisma.emailCampaign.update({
        where: { id: log.campaignId },
        data: { bounceCount: { increment: 1 } },
      });
      await addToSuppressionList({
        workspaceId: log.workspaceId,
        channel: "EMAIL",
        value: targetEmail,
        reason: "BOUNCED",
        source: `email_webhook:${ev.providerMessageId || log.id}`,
      });
      await recordAuditLog({
        workspaceId: log.workspaceId,
        action: "EMAIL_BOUNCED_SUPPRESSED",
        resourceType: "SuppressionEntry",
        details: { email: targetEmail, campaignId: log.campaignId },
      });
      processed++;
    } else if (ev.eventType === "COMPLAINT" && log.status !== "COMPLAINED") {
      await prisma.emailMessageLog.update({
        where: { id: log.id },
        data: {
          status: "COMPLAINED",
          errorMessage: ev.reason || "Spam complaint",
        },
      });
      await prisma.emailCampaign.update({
        where: { id: log.campaignId },
        data: { complaintCount: { increment: 1 } },
      });
      await addToSuppressionList({
        workspaceId: log.workspaceId,
        channel: "EMAIL",
        value: targetEmail,
        reason: "SPAM_COMPLAINT",
        source: `email_webhook:${ev.providerMessageId || log.id}`,
      });
      await recordAuditLog({
        workspaceId: log.workspaceId,
        action: "EMAIL_SPAM_COMPLAINT_SUPPRESSED",
        resourceType: "SuppressionEntry",
        details: { email: targetEmail, campaignId: log.campaignId },
      });
      processed++;
    }
  }

  return NextResponse.json({ received: true, processed });
}

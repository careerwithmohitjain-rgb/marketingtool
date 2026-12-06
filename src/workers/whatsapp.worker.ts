import { Worker, Job } from "bullmq";
import { prisma } from "@/lib/prisma";
import { getRedisClient } from "@/lib/redis";
import { QUEUE_NAMES, WhatsAppJobPayload } from "@/lib/queues";
import { isContactSuppressed } from "@/lib/compliance";
import {
  getMetaTierLimits,
  sendWhatsAppTemplateMessage,
} from "@/lib/whatsapp-cloud";

export async function processWhatsAppJob(job: Job<WhatsAppJobPayload>) {
  const data = job.data;

  // Double-check suppression list right before dispatch
  const suppressed = await isContactSuppressed(
    data.workspaceId,
    "WHATSAPP",
    data.phone
  );
  if (suppressed) {
    await prisma.whatsAppMessageLog.update({
      where: { id: data.messageLogId },
      data: {
        status: "OPTED_OUT",
        errorMessage: "Skipped at dispatch: phone is on suppression list",
      },
    });
    await prisma.whatsAppCampaign.update({
      where: { id: data.campaignId },
      data: { optedOutCount: { increment: 1 } },
    });
    return { skipped: true, reason: "suppressed" };
  }

  const config = await prisma.whatsAppConfig.findUnique({
    where: { workspaceId: data.workspaceId },
  });
  if (!config) {
    throw new Error("WhatsApp Business Cloud API config not found for workspace");
  }

  // Respect Meta messaging tier pacing
  const tierLimits = getMetaTierLimits(config.messagingTier);
  const minDelayMs = Math.ceil(1000 / Math.max(1, tierLimits.maxMessagesPerSecond));
  await new Promise((resolve) => setTimeout(resolve, minDelayMs));

  await prisma.whatsAppCampaign.updateMany({
    where: { id: data.campaignId, status: { in: ["QUEUED", "SCHEDULED"] } },
    data: { status: "SENDING", startedAt: new Date() },
  });

  const { metaMessageId } = await sendWhatsAppTemplateMessage({
    accessToken: config.accessToken,
    phoneNumberId: config.phoneNumberId,
    toPhone: data.phone,
    templateName: data.templateName,
    languageCode: data.languageCode,
    bodyParams: data.bodyParams,
    headerType: data.headerType,
    headerMediaUrl: data.headerMediaUrl,
  });

  await prisma.whatsAppMessageLog.update({
    where: { id: data.messageLogId },
    data: {
      status: "SENT",
      metaMessageId,
      sentAt: new Date(),
    },
  });

  await prisma.whatsAppCampaign.update({
    where: { id: data.campaignId },
    data: { sentCount: { increment: 1 } },
  });

  // Check if all message logs for campaign are no longer QUEUED
  const remaining = await prisma.whatsAppMessageLog.count({
    where: { campaignId: data.campaignId, status: "QUEUED" },
  });
  if (remaining === 0) {
    await prisma.whatsAppCampaign.update({
      where: { id: data.campaignId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
  }

  return { sent: true, metaMessageId };
}

export function startWhatsAppWorker() {
  const worker = new Worker<WhatsAppJobPayload>(
    QUEUE_NAMES.WHATSAPP_CAMPAIGN,
    processWhatsAppJob,
    {
      connection: getRedisClient() as never,
      concurrency: 5,
      limiter: {
        max: 20,
        duration: 1000,
      },
    }
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const isFinalAttempt = job.attemptsMade >= (job.opts.attempts || 1);
    if (isFinalAttempt) {
      await prisma.whatsAppMessageLog.update({
        where: { id: job.data.messageLogId },
        data: {
          status: "FAILED",
          failedAt: new Date(),
          errorMessage: err.message,
        },
      });
      await prisma.whatsAppCampaign.update({
        where: { id: job.data.campaignId },
        data: { failedCount: { increment: 1 } },
      });
    }
  });

  return worker;
}

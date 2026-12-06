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

  // Respect Meta messaging tier pacing (only throttle when lower tiers require it)
  const tierLimits = getMetaTierLimits(config.messagingTier);
  if (tierLimits.maxMessagesPerSecond < 50) {
    const minDelayMs = Math.ceil(1000 / Math.max(1, tierLimits.maxMessagesPerSecond));
    await new Promise((resolve) => setTimeout(resolve, minDelayMs));
  }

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

  const updatedCampaign = await prisma.whatsAppCampaign.update({
    where: { id: data.campaignId },
    data: { sentCount: { increment: 1 } },
    select: { totalRecipients: true, sentCount: true, failedCount: true },
  });

  if (
    updatedCampaign.sentCount + updatedCampaign.failedCount >=
    updatedCampaign.totalRecipients
  ) {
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
      concurrency: 25,
      limiter: {
        max: 80,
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
      const updated = await prisma.whatsAppCampaign.update({
        where: { id: job.data.campaignId },
        data: { failedCount: { increment: 1 } },
        select: { totalRecipients: true, sentCount: true, failedCount: true },
      });
      if (updated.sentCount + updated.failedCount >= updated.totalRecipients) {
        await prisma.whatsAppCampaign.update({
          where: { id: job.data.campaignId },
          data: {
            status: updated.sentCount === 0 ? "FAILED" : "COMPLETED",
            completedAt: new Date(),
          },
        });
      }
    }
  });

  return worker;
}

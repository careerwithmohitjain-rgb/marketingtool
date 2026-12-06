import { Worker, Job } from "bullmq";
import { prisma } from "@/lib/prisma";
import { getRedisClient } from "@/lib/redis";
import { EmailJobPayload, QUEUE_NAMES } from "@/lib/queues";
import { isContactSuppressed } from "@/lib/compliance";
import { sendEmailViaProvider } from "@/lib/email-provider";

export async function processEmailJob(job: Job<EmailJobPayload>) {
  const data = job.data;

  // Double-check global suppression list before sending
  const suppressed = await isContactSuppressed(
    data.workspaceId,
    "EMAIL",
    data.email
  );
  if (suppressed) {
    await prisma.emailMessageLog.update({
      where: { id: data.messageLogId },
      data: {
        status: "UNSUBSCRIBED",
        errorMessage: "Skipped at dispatch: email is on suppression list",
      },
    });
    return { skipped: true, reason: "suppressed" };
  }

  await prisma.emailCampaign.updateMany({
    where: { id: data.campaignId, status: { in: ["QUEUED", "SCHEDULED"] } },
    data: { status: "SENDING", startedAt: new Date() },
  });

  const { providerMessageId } = await sendEmailViaProvider({
    fromName: data.fromName,
    fromEmail: data.fromEmail,
    toEmail: data.email,
    replyTo: data.replyTo,
    subject: data.subject,
    htmlBody: data.htmlContent,
    unsubscribeUrl: data.unsubscribeUrl,
  });

  await prisma.emailMessageLog.update({
    where: { id: data.messageLogId },
    data: {
      status: "SENT",
      providerMessageId,
      sentAt: new Date(),
    },
  });

  await prisma.emailCampaign.update({
    where: { id: data.campaignId },
    data: { sentCount: { increment: 1 } },
  });

  const remaining = await prisma.emailMessageLog.count({
    where: { campaignId: data.campaignId, status: "QUEUED" },
  });
  if (remaining === 0) {
    await prisma.emailCampaign.update({
      where: { id: data.campaignId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
  }

  return { sent: true, providerMessageId };
}

export function startEmailWorker() {
  const worker = new Worker<EmailJobPayload>(
    QUEUE_NAMES.EMAIL_CAMPAIGN,
    processEmailJob,
    {
      connection: getRedisClient() as never,
      concurrency: 10,
      limiter: {
        max: 50,
        duration: 1000,
      },
    }
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const isFinalAttempt = job.attemptsMade >= (job.opts.attempts || 1);
    if (isFinalAttempt) {
      await prisma.emailMessageLog.update({
        where: { id: job.data.messageLogId },
        data: {
          status: "FAILED",
          errorMessage: err.message,
        },
      });
      await prisma.emailCampaign.update({
        where: { id: job.data.campaignId },
        data: { failedCount: { increment: 1 } },
      });
    }
  });

  return worker;
}

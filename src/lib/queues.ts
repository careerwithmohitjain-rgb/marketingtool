import { Queue } from "bullmq";
import { getProducerRedisClient } from "@/lib/redis";

export const QUEUE_NAMES = {
  WHATSAPP_CAMPAIGN: "whatsapp-campaign-dispatch",
  EMAIL_CAMPAIGN: "email-campaign-dispatch",
} as const;

export interface WhatsAppJobPayload {
  workspaceId: string;
  campaignId: string;
  messageLogId: string;
  contactId: string;
  phone: string;
  templateName: string;
  languageCode: string;
  bodyParams: string[];
  headerType: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
  headerMediaUrl?: string | null;
}

export interface EmailJobPayload {
  workspaceId: string;
  campaignId: string;
  messageLogId: string;
  contactId: string;
  email: string;
  subject: string;
  previewText?: string | null;
  fromName: string;
  fromEmail: string;
  replyTo?: string | null;
  htmlContent: string;
  unsubscribeUrl: string;
  variant: "A" | "B";
}

let whatsappQueue: Queue<WhatsAppJobPayload> | null = null;
let emailQueue: Queue<EmailJobPayload> | null = null;

export function getWhatsAppQueue(): Queue<WhatsAppJobPayload> {
  if (!whatsappQueue) {
    whatsappQueue = new Queue<WhatsAppJobPayload>(QUEUE_NAMES.WHATSAPP_CAMPAIGN, {
      connection: getProducerRedisClient() as never,
      defaultJobOptions: {
        attempts: 4,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
  }
  return whatsappQueue;
}

export function getEmailQueue(): Queue<EmailJobPayload> {
  if (!emailQueue) {
    emailQueue = new Queue<EmailJobPayload>(QUEUE_NAMES.EMAIL_CAMPAIGN, {
      connection: getProducerRedisClient() as never,
      defaultJobOptions: {
        attempts: 4,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
  }
  return emailQueue;
}

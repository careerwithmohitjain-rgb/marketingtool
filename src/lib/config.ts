export const APP_CONFIG = {
  appName: process.env.NEXT_PUBLIC_APP_NAME || "PulseReach Marketing Hub",
  brandName: process.env.NEXT_PUBLIC_BRAND_NAME || "PulseReach",
  appUrl: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  metaGraphVersion: process.env.META_GRAPH_API_VERSION || "v21.0",
  emailProvider: (process.env.EMAIL_PROVIDER || "ses").toLowerCase() as
    | "ses"
    | "resend"
    | "brevo"
    | "sendgrid"
    | "mock",
  whatsappCreditCost: Number(process.env.WHATSAPP_CREDIT_COST || "2"),
  emailCreditCost: Number(process.env.EMAIL_CREDIT_COST || "1"),
  defaultDailyWhatsAppLimit: Number(
    process.env.DEFAULT_NEW_WORKSPACE_DAILY_WHATSAPP_LIMIT || "250"
  ),
  defaultDailyEmailLimit: Number(
    process.env.DEFAULT_NEW_WORKSPACE_DAILY_EMAIL_LIMIT || "500"
  ),
};

export const CREDIT_PACKS = [
  {
    id: "starter",
    name: "Starter Pack",
    credits: 5000,
    priceInr: 999,
    priceUsd: 12,
    description: "Great for testing campaigns & small lists",
  },
  {
    id: "growth",
    name: "Growth Pack",
    credits: 25000,
    priceInr: 3999,
    priceUsd: 49,
    popular: true,
    description: "Best for growing teams running weekly campaigns",
  },
  {
    id: "scale",
    name: "Scale Pack",
    credits: 100000,
    priceInr: 12999,
    priceUsd: 149,
    description: "High-volume sending with priority throughput",
  },
] as const;

export const OPT_OUT_KEYWORDS = new Set([
  "stop",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
  "optout",
  "opt-out",
  "stopall",
]);

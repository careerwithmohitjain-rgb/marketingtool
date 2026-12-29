import { APP_CONFIG } from "@/lib/config";
import { WhatsAppMessagingTier } from "@prisma/client";
import crypto from "crypto";

export interface WhatsAppButtonInput {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
  text: string;
  url?: string;
  phone_number?: string;
}

export interface MetaTemplatePayload {
  name: string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
  language: string;
  headerType: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
  headerContent?: string | null;
  bodyText: string;
  footerText?: string | null;
  buttons: WhatsAppButtonInput[];
}

export function extractTemplateVariables(text: string): string[] {
  const matches = new Set<string>();
  const regex = /\{\{(\d+)\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    matches.add(match[1]);
  }
  return Array.from(matches).sort((a, b) => Number(a) - Number(b));
}

export function renderWhatsAppPreview(
  bodyText: string,
  variableMapping: Record<string, string>,
  sampleContact: {
    firstName?: string;
    lastName?: string;
    city?: string | null;
    email?: string | null;
    phone?: string | null;
    customFields?: Record<string, unknown>;
  }
): { renderedBody: string; orderedParams: string[] } {
  const vars = extractTemplateVariables(bodyText);
  const orderedParams: string[] = [];
  let rendered = bodyText;

  for (const idx of vars) {
    const field = variableMapping[idx] || "firstName";
    let value = "";
    if (field === "firstName") value = sampleContact.firstName || "Friend";
    else if (field === "lastName") value = sampleContact.lastName || "";
    else if (field === "fullName")
      value = `${sampleContact.firstName || ""} ${sampleContact.lastName || ""}`.trim() || "Friend";
    else if (field === "city") value = sampleContact.city || "your city";
    else if (field === "email") value = sampleContact.email || "";
    else if (field === "phone") value = sampleContact.phone || "";
    else if (field.startsWith("literal:")) value = field.slice("literal:".length);
    else if (sampleContact.customFields && field in sampleContact.customFields) {
      value = String(sampleContact.customFields[field] ?? "");
    }

    orderedParams.push(value || "-");
    rendered = rendered.replaceAll(`{{${idx}}}`, value || "-");
  }

  return { renderedBody: rendered, orderedParams };
}

/**
 * Returns BullMQ rate limiter settings & per-tier daily caps aligned with Meta Cloud API tiers.
 */
export function getMetaTierLimits(tier: WhatsAppMessagingTier): {
  dailyCap: number;
  maxMessagesPerSecond: number;
} {
  switch (tier) {
    case "TIER_250":
      return { dailyCap: 250, maxMessagesPerSecond: 5 };
    case "TIER_1K":
      return { dailyCap: 1000, maxMessagesPerSecond: 15 };
    case "TIER_10K":
      return { dailyCap: 10000, maxMessagesPerSecond: 35 };
    case "TIER_100K":
      return { dailyCap: 100000, maxMessagesPerSecond: 60 };
    case "UNLIMITED":
      return { dailyCap: 1000000, maxMessagesPerSecond: 80 };
    default:
      return { dailyCap: 250, maxMessagesPerSecond: 5 };
  }
}

export function buildMetaTemplateComponents(input: MetaTemplatePayload) {
  const components: Array<Record<string, unknown>> = [];

  if (input.headerType === "TEXT" && input.headerContent) {
    components.push({
      type: "HEADER",
      format: "TEXT",
      text: input.headerContent,
    });
  } else if (
    input.headerType === "IMAGE" ||
    input.headerType === "VIDEO" ||
    input.headerType === "DOCUMENT"
  ) {
    components.push({
      type: "HEADER",
      format: input.headerType,
      example: {
        header_handle: [input.headerContent || "https://example.com/sample"],
      },
    });
  }

  const vars = extractTemplateVariables(input.bodyText);
  const bodyComponent: Record<string, unknown> = {
    type: "BODY",
    text: input.bodyText,
  };
  if (vars.length > 0) {
    bodyComponent.example = {
      body_text: [vars.map((v) => `sample_${v}`)],
    };
  }
  components.push(bodyComponent);

  if (input.footerText?.trim()) {
    components.push({
      type: "FOOTER",
      text: input.footerText.trim(),
    });
  }

  if (input.buttons && input.buttons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: input.buttons.map((b) => {
        if (b.type === "URL") {
          return { type: "URL", text: b.text, url: b.url };
        }
        if (b.type === "PHONE_NUMBER") {
          return { type: "PHONE_NUMBER", text: b.text, phone_number: b.phone_number };
        }
        return { type: "QUICK_REPLY", text: b.text };
      }),
    });
  }

  return components;
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string | undefined
): boolean {
  if (!appSecret) return true; // If META_APP_SECRET is unset in dev, allow unsigned test payloads
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;

  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");

  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function verifyMetaPhoneNumber(params: {
  accessToken: string;
  phoneNumberId: string;
}) {
  const url = `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${params.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${params.accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Meta Graph API error (${res.status}): ${errText}`);
  }
  return (await res.json()) as {
    id: string;
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
  };
}

export async function uploadMediaHandleToMeta(params: {
  accessToken: string;
  mediaUrl: string;
}): Promise<string> {
  // 1. Discover Meta App ID dynamically from the access token
  const appRes = await fetch(
    `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/app`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (!appRes.ok) {
    throw new Error(`Could not resolve Meta App ID (${appRes.status}): ${await appRes.text()}`);
  }
  const appJson = (await appRes.json()) as { id: string };

  // 2. Download the uploaded media bytes (e.g. from Supabase Storage)
  const fileRes = await fetch(params.mediaUrl);
  if (!fileRes.ok) {
    throw new Error(`Could not fetch media URL (${fileRes.status}) for Meta upload`);
  }
  const contentType = fileRes.headers.get("content-type") || "image/png";
  const arrayBuffer = await fileRes.arrayBuffer();

  // 3. Create Resumable Upload session
  const sessionRes = await fetch(
    `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${appJson.id}/uploads?file_length=${arrayBuffer.byteLength}&file_type=${encodeURIComponent(contentType)}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }
  );
  if (!sessionRes.ok) {
    throw new Error(`Meta upload session failed (${sessionRes.status}): ${await sessionRes.text()}`);
  }
  const sessionJson = (await sessionRes.json()) as { id: string };

  // 4. Upload file bytes to get header_handle (`h`)
  const uploadRes = await fetch(
    `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${sessionJson.id}`,
    {
      method: "POST",
      headers: {
        Authorization: `OAuth ${params.accessToken}`,
        file_offset: "0",
      },
      body: arrayBuffer,
    }
  );
  if (!uploadRes.ok) {
    throw new Error(`Meta media handle upload failed (${uploadRes.status}): ${await uploadRes.text()}`);
  }
  const uploadJson = (await uploadRes.json()) as { h?: string };
  if (!uploadJson.h) {
    throw new Error("Meta upload did not return a header handle");
  }
  return uploadJson.h;
}

export async function submitTemplateToMeta(params: {
  accessToken: string;
  wabaId: string;
  template: MetaTemplatePayload;
}) {
  const url = `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${params.wabaId}/message_templates`;
  let templateToBuild = params.template;

  // If header is IMAGE/VIDEO/DOCUMENT and headerContent is an HTTPS URL, convert to Meta header_handle
  if (
    (params.template.headerType === "IMAGE" ||
      params.template.headerType === "VIDEO" ||
      params.template.headerType === "DOCUMENT") &&
    params.template.headerContent?.startsWith("http")
  ) {
    const handle = await uploadMediaHandleToMeta({
      accessToken: params.accessToken,
      mediaUrl: params.template.headerContent,
    });
    templateToBuild = { ...params.template, headerContent: handle };
  }

  const components = buildMetaTemplateComponents(templateToBuild);

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: params.template.name.toLowerCase().replace(/[^a-z0-9_]/g, "_"),
      category: params.template.category,
      language: params.template.language,
      components,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Meta template submission failed (${res.status}): ${err}`);
  }

  return (await res.json()) as { id: string; status?: string };
}

export async function fetchTemplatesFromMeta(params: {
  accessToken: string;
  wabaId: string;
}) {
  const url = `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${params.wabaId}/message_templates?limit=100`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${params.accessToken}` },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Meta template sync failed (${res.status}): ${err}`);
  }
  return (await res.json()) as {
    data: Array<{
      id: string;
      name: string;
      status: string;
      category: string;
      language: string;
      rejected_reason?: string;
      components?: Array<{
        type: string;
        format?: string;
        text?: string;
        buttons?: Array<{ type: string; text: string; url?: string; phone_number?: string }>;
      }>;
    }>;
  };
}

export async function sendWhatsAppTemplateMessage(params: {
  accessToken: string;
  phoneNumberId: string;
  toPhone: string;
  templateName: string;
  languageCode: string;
  bodyParams: string[];
  headerType?: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
  headerMediaUrl?: string | null;
}) {
  const url = `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${params.phoneNumberId}/messages`;

  const components: Array<Record<string, unknown>> = [];
  if (
    params.headerMediaUrl &&
    (params.headerType === "IMAGE" ||
      params.headerType === "VIDEO" ||
      params.headerType === "DOCUMENT")
  ) {
    components.push({
      type: "header",
      parameters: [
        params.headerType === "IMAGE"
          ? { type: "image", image: { link: params.headerMediaUrl } }
          : params.headerType === "VIDEO"
            ? { type: "video", video: { link: params.headerMediaUrl } }
            : { type: "document", document: { link: params.headerMediaUrl } },
      ],
    });
  }

  if (params.bodyParams.length > 0) {
    components.push({
      type: "body",
      parameters: params.bodyParams.map((text) => ({ type: "text", text })),
    });
  }

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: params.toPhone.replace(/^\+/, ""),
    type: "template",
    template: {
      name: params.templateName,
      language: { code: params.languageCode },
      ...(components.length > 0 ? { components } : {}),
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Meta send failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    messages?: Array<{ id: string }>;
  };

  return {
    metaMessageId: data.messages?.[0]?.id || `wamid.${crypto.randomUUID()}`,
  };
}

export async function sendWhatsAppTextReply(params: {
  accessToken: string;
  phoneNumberId: string;
  toPhone: string;
  text: string;
}) {
  const url = `https://graph.facebook.com/${APP_CONFIG.metaGraphVersion}/${params.phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: params.toPhone.replace(/^\+/, ""),
      type: "text",
      text: { body: params.text },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Meta reply failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { messages?: Array<{ id: string }> };
  return {
    metaMessageId: data.messages?.[0]?.id || `wamid.${crypto.randomUUID()}`,
  };
}

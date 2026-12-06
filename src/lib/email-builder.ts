import crypto from "crypto";
import { APP_CONFIG } from "@/lib/config";

export type EmailBlock =
  | {
      id: string;
      type: "heading";
      text: string;
      align?: "left" | "center" | "right";
      color?: string;
    }
  | {
      id: string;
      type: "text";
      text: string;
      align?: "left" | "center" | "right";
      color?: string;
    }
  | {
      id: string;
      type: "image";
      src: string;
      alt?: string;
      href?: string;
    }
  | {
      id: string;
      type: "button";
      label: string;
      url: string;
      bgColor?: string;
      textColor?: string;
      align?: "left" | "center" | "right";
    }
  | {
      id: string;
      type: "divider";
    }
  | {
      id: string;
      type: "spacer";
      height?: number;
    };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function compileBlocksToHtml(blocks: EmailBlock[], previewText?: string): string {
  const inner = blocks
    .map((block) => {
      switch (block.type) {
        case "heading":
          return `<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:700;text-align:${block.align || "left"};color:${block.color || "#0f172a"};">${escapeHtml(block.text)}</h1>`;
        case "text":
          return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;text-align:${block.align || "left"};color:${block.color || "#334155"};">${escapeHtml(block.text).replace(/\n/g, "<br/>")}</p>`;
        case "image": {
          const img = `<img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt || "")}" style="max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto 16px;" />`;
          return block.href
            ? `<a href="${escapeHtml(block.href)}" target="_blank" style="text-decoration:none;">${img}</a>`
            : img;
        }
        case "button":
          return `<div style="text-align:${block.align || "center"};margin:24px 0;"><a href="${escapeHtml(block.url)}" target="_blank" style="display:inline-block;padding:12px 24px;background-color:${block.bgColor || "#2563eb"};color:${block.textColor || "#ffffff"};text-decoration:none;border-radius:6px;font-weight:600;font-size:15px;">${escapeHtml(block.label)}</a></div>`;
        case "divider":
          return `<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;" />`;
        case "spacer":
          return `<div style="height:${block.height || 20}px;"></div>`;
      }
    })
    .join("\n");

  const hiddenPreview = previewText
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(previewText)}</div>`
    : "";

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
${hiddenPreview}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;border:1px solid #e2e8f0;padding:32px;">
        <tr>
          <td>
            ${inner}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

function getTrackingSecret(): string {
  return (
    process.env.EMAIL_TRACKING_SECRET ||
    process.env.AUTH_SECRET ||
    "dev-tracking-secret-key"
  );
}

export function signTrackingToken(payload: Record<string, string>): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getTrackingSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyTrackingToken(token: string): Record<string, string> | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getTrackingSecret())
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(data, "base64url").toString("utf-8")) as Record<
      string,
      string
    >;
  } catch {
    return null;
  }
}

export function buildSignedUnsubscribeUrl(params: {
  workspaceId: string;
  contactId: string;
  email: string;
  messageLogId?: string;
}): string {
  const token = signTrackingToken({
    w: params.workspaceId,
    c: params.contactId,
    e: params.email,
    ...(params.messageLogId ? { m: params.messageLogId } : {}),
  });
  return `${APP_CONFIG.appUrl}/api/email/unsubscribe?t=${encodeURIComponent(token)}`;
}

export function personalizeAndAppendComplianceFooter(params: {
  html: string;
  subject: string;
  contact: {
    firstName: string;
    lastName: string;
    email: string | null;
    city: string | null;
    country: string | null;
    customFields: Record<string, unknown>;
  };
  physicalAddress: string;
  brandName: string;
  unsubscribeUrl: string;
}): { html: string; subject: string } {
  const replacements: Record<string, string> = {
    "{{first_name}}": params.contact.firstName || "there",
    "{{last_name}}": params.contact.lastName || "",
    "{{email}}": params.contact.email || "",
    "{{city}}": params.contact.city || "",
    "{{country}}": params.contact.country || "",
    "{{brand_name}}": params.brandName,
    "{{physical_address}}": params.physicalAddress,
    "{{unsubscribe_url}}": params.unsubscribeUrl,
  };

  for (const [k, v] of Object.entries(params.contact.customFields || {})) {
    replacements[`{{${k}}}`] = v !== undefined && v !== null ? String(v) : "";
  }

  let html = params.html;
  let subject = params.subject;

  for (const [token, val] of Object.entries(replacements)) {
    html = html.replaceAll(token, val);
    subject = subject.replaceAll(token, val);
  }

  // Always enforce mandatory unsubscribe link and physical address footer
  const hasUnsubLink = html.includes(params.unsubscribeUrl);
  const hasPhysicalAddress = html
    .toLowerCase()
    .includes(params.physicalAddress.toLowerCase().slice(0, 12));

  if (!hasUnsubLink || !hasPhysicalAddress) {
    const complianceFooter = `
<div style="margin:24px auto 0;max-width:600px;padding:16px;text-align:center;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <p style="margin:0 0 6px;">Sent by <strong>${escapeHtml(params.brandName)}</strong> &middot; ${escapeHtml(params.physicalAddress)}</p>
  <p style="margin:0;">You received this email because you opted in to updates. <a href="${params.unsubscribeUrl}" style="color:#2563eb;text-decoration:underline;">Unsubscribe instantly</a></p>
</div>`;
    if (html.includes("</body>")) {
      html = html.replace("</body>", `${complianceFooter}\n</body>`);
    } else {
      html = `${html}\n${complianceFooter}`;
    }
  }

  return { html, subject };
}

export function injectEmailTracking(params: {
  html: string;
  messageLogId: string;
  unsubscribeUrl: string;
}): string {
  const openToken = signTrackingToken({ m: params.messageLogId, a: "open" });
  const pixelUrl = `${APP_CONFIG.appUrl}/api/email/track/open?t=${encodeURIComponent(openToken)}`;
  const pixelTag = `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:none;border:0;" />`;

  // Rewrite external links (skipping unsubscribeUrl and mailto/tel anchors)
  let trackedHtml = params.html.replace(
    /href=(["'])(https?:\/\/[^"']+)\1/gi,
    (_full, quote: string, targetUrl: string) => {
      if (targetUrl === params.unsubscribeUrl || targetUrl.includes("/api/email/unsubscribe")) {
        return `href=${quote}${targetUrl}${quote}`;
      }
      const clickToken = signTrackingToken({
        m: params.messageLogId,
        u: targetUrl,
      });
      const redirectUrl = `${APP_CONFIG.appUrl}/api/email/track/click?t=${encodeURIComponent(clickToken)}`;
      return `href=${quote}${redirectUrl}${quote}`;
    }
  );

  if (trackedHtml.includes("</body>")) {
    trackedHtml = trackedHtml.replace("</body>", `${pixelTag}</body>`);
  } else {
    trackedHtml = `${trackedHtml}${pixelTag}`;
  }

  return trackedHtml;
}

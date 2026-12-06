import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyTrackingToken } from "@/lib/email-builder";
import { addToSuppressionList } from "@/lib/compliance";
import { recordAuditLog } from "@/lib/audit";

async function handleUnsubscribe(token: string) {
  const payload = verifyTrackingToken(token);
  if (!payload?.w || !payload?.e) {
    return { ok: false, error: "Invalid or expired unsubscribe link" };
  }

  await addToSuppressionList({
    workspaceId: payload.w,
    channel: "EMAIL",
    value: payload.e,
    reason: "UNSUBSCRIBED",
    source: payload.m ? `email_log:${payload.m}` : "one_click_unsubscribe",
  });

  if (payload.m) {
    const log = await prisma.emailMessageLog.findUnique({
      where: { id: payload.m },
    });
    if (log && !log.unsubscribedAt) {
      await prisma.emailMessageLog.update({
        where: { id: log.id },
        data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date() },
      });
      await prisma.emailCampaign.update({
        where: { id: log.campaignId },
        data: { unsubscribeCount: { increment: 1 } },
      });
    }
  }

  await recordAuditLog({
    workspaceId: payload.w,
    action: "EMAIL_UNSUBSCRIBED",
    resourceType: "SuppressionEntry",
    details: { email: payload.e },
  });

  return { ok: true, email: payload.e };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get("preview") === "true") {
    return new NextResponse(
      `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:48px;text-align:center;"><h2>Unsubscribe Preview</h2><p>In a live campaign, clicking this link unsubscribes the recipient immediately.</p></body></html>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const token = searchParams.get("t");
  if (!token) {
    return NextResponse.json({ error: "Missing unsubscribe token" }, { status: 400 });
  }

  const res = await handleUnsubscribe(token);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }

  return new NextResponse(
    `<!DOCTYPE html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f8fafc;padding:48px 16px;text-align:center;"><div style="max-width:460px;margin:0 auto;background:#fff;padding:32px;border-radius:12px;border:1px solid #e2e8f0;"><h2 style="margin:0 0 12px;color:#0f172a;">You have been unsubscribed</h2><p style="color:#475569;margin:0;">${res.email} has been added to the suppression list and will no longer receive marketing emails from this workspace.</p></div></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

/**
 * RFC 8058 One-Click List-Unsubscribe-Post handler
 */
export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("t");
  if (!token) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }

  const res = await handleUnsubscribe(token);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }

  return NextResponse.json({ unsubscribed: true, email: res.email });
}

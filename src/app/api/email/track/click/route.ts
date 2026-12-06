import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyTrackingToken } from "@/lib/email-builder";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("t");

  if (!token) {
    return NextResponse.json({ error: "Missing tracking token" }, { status: 400 });
  }

  const payload = verifyTrackingToken(token);
  if (!payload?.u || !payload?.m) {
    return NextResponse.json({ error: "Invalid tracking token" }, { status: 400 });
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(payload.u);
    if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
      return NextResponse.json({ error: "Unsupported URL protocol" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Invalid destination URL" }, { status: 400 });
  }

  try {
    const log = await prisma.emailMessageLog.findUnique({
      where: { id: payload.m },
    });
    if (log) {
      const isFirstClick = log.clickCount === 0;
      await prisma.emailMessageLog.update({
        where: { id: log.id },
        data: {
          clickCount: { increment: 1 },
          clickedAt: log.clickedAt || new Date(),
          status: "CLICKED",
        },
      });
      await prisma.emailCampaign.update({
        where: { id: log.campaignId },
        data: {
          clickCount: { increment: 1 },
          ...(isFirstClick ? { uniqueClickCount: { increment: 1 } } : {}),
        },
      });
    }
  } catch (err) {
    console.error("Click tracking error:", err);
  }

  return NextResponse.redirect(targetUrl.toString(), 302);
}

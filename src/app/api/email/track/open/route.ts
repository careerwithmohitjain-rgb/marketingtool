import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyTrackingToken } from "@/lib/email-builder";

const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("t");

  if (token) {
    const payload = verifyTrackingToken(token);
    if (payload?.m) {
      try {
        const log = await prisma.emailMessageLog.findUnique({
          where: { id: payload.m },
        });
        if (log) {
          const isFirstOpen = log.openCount === 0;
          await prisma.emailMessageLog.update({
            where: { id: log.id },
            data: {
              openCount: { increment: 1 },
              openedAt: log.openedAt || new Date(),
              status:
                log.status === "SENT" || log.status === "DELIVERED" || log.status === "QUEUED"
                  ? "OPENED"
                  : log.status,
            },
          });
          await prisma.emailCampaign.update({
            where: { id: log.campaignId },
            data: {
              openCount: { increment: 1 },
              ...(isFirstOpen ? { uniqueOpenCount: { increment: 1 } } : {}),
            },
          });
        }
      } catch (err) {
        console.error("Open tracking error:", err);
      }
    }
  }

  return new NextResponse(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    },
  });
}

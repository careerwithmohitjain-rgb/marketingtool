import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { addWorkspaceCredits } from "@/lib/credits";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const sig = request.headers.get("x-razorpay-signature");
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

  if (secret) {
    if (!sig) {
      return NextResponse.json({ error: "Missing signature" }, { status: 401 });
    }
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    if (sig !== expected) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }
  }

  let payload: {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id: string;
          order_id?: string;
          notes?: { workspaceId?: string; credits?: string; packId?: string };
        };
      };
    };
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (payload.event === "payment.captured") {
    const entity = payload.payload?.payment?.entity;
    const workspaceId = entity?.notes?.workspaceId;
    const credits = Number(entity?.notes?.credits || "0");

    if (entity?.id && workspaceId && credits > 0) {
      const alreadyCredited = await prisma.creditTransaction.findFirst({
        where: { razorpayPaymentId: entity.id },
      });

      if (!alreadyCredited) {
        await addWorkspaceCredits({
          workspaceId,
          amount: credits,
          type: "TOPUP",
          description: `Razorpay top-up (${entity.notes?.packId || "credits"})`,
          razorpayOrderId: entity.order_id,
          razorpayPaymentId: entity.id,
        });
      }
    }
  }

  return NextResponse.json({ received: true });
}

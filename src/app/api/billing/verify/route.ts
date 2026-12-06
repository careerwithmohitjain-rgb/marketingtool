import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { getAuthContext } from "@/lib/auth";
import { CREDIT_PACKS } from "@/lib/config";
import { addWorkspaceCredits, verifyRazorpayPaymentSignature } from "@/lib/credits";
import { recordAuditLog } from "@/lib/audit";

const verifySchema = z.object({
  packId: z.enum(["starter", "growth", "scale"]),
  razorpayOrderId: z.string(),
  razorpayPaymentId: z.string().optional(),
  razorpaySignature: z.string().optional(),
  simulatePlaceholder: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment payload" }, { status: 400 });
  }

  const pack = CREDIT_PACKS.find((p) => p.id === parsed.data.packId);
  if (!pack) return NextResponse.json({ error: "Pack not found" }, { status: 404 });

  const secret = process.env.RAZORPAY_KEY_SECRET;
  const paymentId =
    parsed.data.razorpayPaymentId || `pay_sim_${crypto.randomBytes(6).toString("hex")}`;

  if (secret && !parsed.data.simulatePlaceholder) {
    if (!parsed.data.razorpayPaymentId || !parsed.data.razorpaySignature) {
      return NextResponse.json(
        { error: "Missing Razorpay payment ID or signature" },
        { status: 400 }
      );
    }
    const valid = verifyRazorpayPaymentSignature({
      orderId: parsed.data.razorpayOrderId,
      paymentId: parsed.data.razorpayPaymentId,
      signature: parsed.data.razorpaySignature,
      secret,
    });
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid Razorpay signature" },
        { status: 400 }
      );
    }
  } else if (secret && parsed.data.simulatePlaceholder) {
    return NextResponse.json(
      { error: "Simulated top-ups are disabled when live Razorpay keys are configured" },
      { status: 403 }
    );
  }

  const result = await addWorkspaceCredits({
    workspaceId: ctx.workspace.id,
    amount: pack.credits,
    type: "TOPUP",
    description: `${pack.name} (+${pack.credits.toLocaleString()} credits)`,
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: paymentId,
  });

  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "CREDITS_PURCHASED",
    resourceType: "CreditTransaction",
    resourceId: result.transaction.id,
    details: {
      packId: pack.id,
      credits: pack.credits,
      razorpayOrderId: parsed.data.razorpayOrderId,
      razorpayPaymentId: paymentId,
    },
  });

  return NextResponse.json({
    ok: true,
    creditBalance: result.balance,
    transaction: result.transaction,
  });
}

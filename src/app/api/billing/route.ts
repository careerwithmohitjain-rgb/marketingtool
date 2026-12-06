import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { APP_CONFIG, CREDIT_PACKS } from "@/lib/config";
import crypto from "crypto";

const createOrderSchema = z.object({
  packId: z.enum(["starter", "growth", "scale"]),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const transactions = await prisma.creditTransaction.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    creditBalance: ctx.workspace.creditBalance,
    pricing: {
      whatsappCreditCost: APP_CONFIG.whatsappCreditCost,
      emailCreditCost: APP_CONFIG.emailCreditCost,
    },
    packs: CREDIT_PACKS,
    razorpayConfigured: Boolean(
      process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    ),
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || "rzp_test_placeholder",
    transactions,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid credit pack" }, { status: 400 });
  }

  const pack = CREDIT_PACKS.find((p) => p.id === parsed.data.packId);
  if (!pack) {
    return NextResponse.json({ error: "Pack not found" }, { status: 404 });
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  // Live Razorpay Order API when keys are configured
  if (keyId && keySecret) {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: pack.priceInr * 100, // paise
        currency: "INR",
        receipt: `rcpt_${ctx.workspace.id.slice(0, 8)}_${Date.now()}`,
        notes: {
          workspaceId: ctx.workspace.id,
          packId: pack.id,
          credits: String(pack.credits),
        },
      }),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Razorpay order creation failed: ${await res.text()}` },
        { status: 400 }
      );
    }

    const order = (await res.json()) as { id: string; amount: number; currency: string };
    return NextResponse.json({
      mode: "razorpay_live",
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId,
      pack,
    });
  }

  // Placeholder mode when Razorpay keys are not configured
  return NextResponse.json({
    mode: "placeholder",
    orderId: `order_sim_${crypto.randomBytes(6).toString("hex")}`,
    amount: pack.priceInr * 100,
    currency: "INR",
    keyId: "rzp_test_placeholder",
    pack,
  });
}

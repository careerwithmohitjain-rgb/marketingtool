import { prisma } from "@/lib/prisma";
import { CreditTransactionType } from "@prisma/client";
import crypto from "crypto";

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  const expected = crypto
    .createHmac("sha256", params.secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");
  const sigBuf = Buffer.from(params.signature);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function deductWorkspaceCredits(params: {
  workspaceId: string;
  amount: number;
  type: CreditTransactionType;
  description: string;
  referenceId?: string;
}) {
  if (params.amount <= 0) {
    throw new Error("Credit deduction amount must be positive");
  }

  return prisma.$transaction(async (tx) => {
    const ws = await tx.workspace.findUnique({
      where: { id: params.workspaceId },
      select: { creditBalance: true },
    });

    if (!ws) {
      throw new Error("Workspace not found");
    }

    if (ws.creditBalance < params.amount) {
      throw new Error(
        `Insufficient credits: need ${params.amount}, available ${ws.creditBalance}`
      );
    }

    const updated = await tx.workspace.update({
      where: { id: params.workspaceId },
      data: { creditBalance: { decrement: params.amount } },
    });

    await tx.creditTransaction.create({
      data: {
        workspaceId: params.workspaceId,
        amount: -params.amount,
        balanceAfter: updated.creditBalance,
        type: params.type,
        description: params.description,
        referenceId: params.referenceId ?? null,
      },
    });

    return updated.creditBalance;
  });
}

export async function addWorkspaceCredits(params: {
  workspaceId: string;
  amount: number;
  type: CreditTransactionType;
  description: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  referenceId?: string;
}) {
  if (params.amount <= 0) {
    throw new Error("Credit addition amount must be positive");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.workspace.update({
      where: { id: params.workspaceId },
      data: { creditBalance: { increment: params.amount } },
    });

    const txRecord = await tx.creditTransaction.create({
      data: {
        workspaceId: params.workspaceId,
        amount: params.amount,
        balanceAfter: updated.creditBalance,
        type: params.type,
        description: params.description,
        razorpayOrderId: params.razorpayOrderId ?? null,
        razorpayPaymentId: params.razorpayPaymentId ?? null,
        referenceId: params.referenceId ?? null,
      },
    });

    return { balance: updated.creditBalance, transaction: txRecord };
  });
}

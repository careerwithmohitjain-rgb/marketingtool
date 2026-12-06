import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { verifyRazorpayPaymentSignature } from "@/lib/credits";
import { CREDIT_PACKS, APP_CONFIG } from "@/lib/config";

describe("Stage 4: Billing & Credits", () => {
  it("verifies Razorpay payment HMAC signatures accurately", () => {
    const secret = "rzp_test_secret_12345";
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";

    const validSig = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: validSig,
        secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: "0".repeat(validSig.length),
        secret,
      })
    ).toBe(false);
  });

  it("defines valid credit packs and per-message credit costs", () => {
    expect(CREDIT_PACKS.length).toBeGreaterThanOrEqual(3);
    expect(APP_CONFIG.whatsappCreditCost).toBeGreaterThan(0);
    expect(APP_CONFIG.emailCreditCost).toBeGreaterThan(0);
  });
});

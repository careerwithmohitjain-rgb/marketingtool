import { describe, it, expect } from "vitest";
import crypto from "crypto";
import {
  buildMetaTemplateComponents,
  extractTemplateVariables,
  getMetaTierLimits,
  renderWhatsAppPreview,
  verifyMetaWebhookSignature,
} from "@/lib/whatsapp-cloud";
import { parsePastedNumbers } from "@/lib/whatsapp-audience";

describe("Stage 2: WhatsApp Bulk Campaigns Module", () => {
  it("extracts template variables and renders personalized WhatsApp preview", () => {
    const body = "Hi {{1}}, welcome to our {{2}} store! Your tier is {{3}}.";
    expect(extractTemplateVariables(body)).toEqual(["1", "2", "3"]);

    const preview = renderWhatsAppPreview(
      body,
      {
        "1": "firstName",
        "2": "city",
        "3": "plan",
      },
      {
        firstName: "Meera",
        city: "Bengaluru",
        customFields: { plan: "Gold" },
      }
    );

    expect(preview.orderedParams).toEqual(["Meera", "Bengaluru", "Gold"]);
    expect(preview.renderedBody).toBe(
      "Hi Meera, welcome to our Bengaluru store! Your tier is Gold."
    );
  });

  it("builds official Meta template components with image/document header and buttons", () => {
    const components = buildMetaTemplateComponents({
      name: "flash_sale_2026",
      category: "MARKETING",
      language: "en_US",
      headerType: "IMAGE",
      headerContent: "https://cdn.example.com/promo.png",
      bodyText: "Hey {{1}}, enjoy 25% off today!",
      footerText: "Reply STOP to opt out",
      buttons: [
        { type: "QUICK_REPLY", text: "Claim Offer" },
        { type: "URL", text: "Shop Now", url: "https://shop.example.com" },
      ],
    });

    expect(components[0]).toMatchObject({ type: "HEADER", format: "IMAGE" });
    expect(components[1]).toMatchObject({
      type: "BODY",
      text: "Hey {{1}}, enjoy 25% off today!",
    });
    expect(components[2]).toMatchObject({
      type: "FOOTER",
      text: "Reply STOP to opt out",
    });
    expect(components[3]).toMatchObject({ type: "BUTTONS" });
  });

  it("maps Meta messaging tiers to rate-limiting caps", () => {
    expect(getMetaTierLimits("TIER_250")).toEqual({
      dailyCap: 250,
      maxMessagesPerSecond: 5,
    });
    expect(getMetaTierLimits("TIER_10K")).toEqual({
      dailyCap: 10000,
      maxMessagesPerSecond: 35,
    });
  });

  it("supports VIDEO header components in Meta templates", () => {
    const components = buildMetaTemplateComponents({
      name: "product_demo_video",
      category: "MARKETING",
      language: "en_US",
      headerType: "VIDEO",
      headerContent: "https://cdn.example.com/demo.mp4",
      bodyText: "Watch our 30s demo, {{1}}!",
      buttons: [{ type: "QUICK_REPLY", text: "Click Here" }],
    });

    expect(components[0]).toMatchObject({ type: "HEADER", format: "VIDEO" });
  });

  it("parses pasted phone numbers, optional names, duplicates, and invalids", () => {
    const parsed = parsePastedNumbers(
      [
        "+919876543210, Riya Sharma, Mumbai",
        "9876543210, Riya Duplicate",
        "9822334455, Priya",
        "123",
      ].join("\n")
    );

    expect(parsed.valid).toHaveLength(2);
    expect(parsed.valid[0]).toEqual({
      phone: "+919876543210",
      firstName: "Riya",
      lastName: "Sharma",
      city: "Mumbai",
    });
    expect(parsed.duplicates).toBe(1);
    expect(parsed.invalid).toHaveLength(1);
  });

  it("verifies Meta webhook HMAC-SHA256 signature", () => {
    const secret = "test_meta_app_secret";
    const body = JSON.stringify({ object: "whatsapp_business_account" });
    const validSig =
      "sha256=" +
      crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

    expect(verifyMetaWebhookSignature(body, validSig, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(verifyMetaWebhookSignature(body, null, secret)).toBe(false);
  });
});

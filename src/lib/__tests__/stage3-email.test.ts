import { describe, it, expect } from "vitest";
import {
  buildSignedUnsubscribeUrl,
  compileBlocksToHtml,
  injectEmailTracking,
  personalizeAndAppendComplianceFooter,
  signTrackingToken,
  verifyTrackingToken,
} from "@/lib/email-builder";
import { provisionDomainRecords } from "@/lib/email-provider";

describe("Stage 3: Bulk Email Campaigns Module", () => {
  it("compiles drag-and-drop blocks into valid HTML email", () => {
    const html = compileBlocksToHtml(
      [
        { id: "1", type: "heading", text: "Hello {{first_name}}", align: "center" },
        { id: "2", type: "text", text: "Welcome to our spring sale in {{city}}." },
        {
          id: "3",
          type: "button",
          label: "Shop Deals",
          url: "https://example.com/deals",
        },
        { id: "4", type: "divider" },
      ],
      "Don't miss 30% off"
    );

    expect(html).toContain("Hello {{first_name}}");
    expect(html).toContain("Shop Deals");
    expect(html).toContain("https://example.com/deals");
    expect(html).toContain("Don&#39;t miss 30% off".replace("&#39;", "'"));
  });

  it("personalizes variables and enforces mandatory unsubscribe link and physical address", () => {
    const unsubUrl = buildSignedUnsubscribeUrl({
      workspaceId: "ws_1",
      contactId: "c_1",
      email: "user@example.com",
      messageLogId: "log_1",
    });

    const personalized = personalizeAndAppendComplianceFooter({
      html: "<html><body><p>Hi {{first_name}}, special offer in {{city}} for {{tier}}!</p></body></html>",
      subject: "Hey {{first_name}}, exclusive offer",
      contact: {
        firstName: "Ananya",
        lastName: "Rao",
        email: "user@example.com",
        city: "Hyderabad",
        country: "India",
        customFields: { tier: "Platinum" },
      },
      physicalAddress: "42 MG Road, Bengaluru 560001",
      brandName: "Acme Corp",
      unsubscribeUrl: unsubUrl,
    });

    expect(personalized.subject).toBe("Hey Ananya, exclusive offer");
    expect(personalized.html).toContain("Hi Ananya, special offer in Hyderabad for Platinum!");
    expect(personalized.html).toContain("42 MG Road, Bengaluru 560001");
    expect(personalized.html).toContain(unsubUrl);
  });

  it("injects open pixel and click tracking while preserving unsubscribe URL", () => {
    const unsubUrl = "http://localhost:3000/api/email/unsubscribe?t=abc";
    const tracked = injectEmailTracking({
      html: `<html><body><a href="https://shop.example.com/sale">Buy</a><a href="${unsubUrl}">Unsub</a></body></html>`,
      messageLogId: "msg_123",
      unsubscribeUrl: unsubUrl,
    });

    expect(tracked).toContain("/api/email/track/open?t=");
    expect(tracked).toContain("/api/email/track/click?t=");
    expect(tracked).toContain(`href="${unsubUrl}"`);
  });

  it("signs and verifies tracking tokens and rejects tampered tokens", () => {
    const token = signTrackingToken({ m: "log_1", u: "https://example.com" });
    expect(verifyTrackingToken(token)).toEqual({
      m: "log_1",
      u: "https://example.com",
    });
    expect(verifyTrackingToken(token + "tamper")).toBeNull();
  });

  it("generates SPF, DKIM, and DMARC DNS records for sending domains", async () => {
    const sesRecords = await provisionDomainRecords("mail.acme.com", "SES");
    expect(sesRecords.spfRecord).toBe("v=spf1 include:amazonses.com ~all");
    expect(sesRecords.dmarcRecord).toContain("v=DMARC1");
    expect(sesRecords.dkimTokens).toHaveLength(3);
    expect(sesRecords.dkimTokens[0].type).toBe("CNAME");
  });
});

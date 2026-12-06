import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import {
  evaluateRecipientEligibility,
  isOptOutKeyword,
  matchesSegmentRules,
} from "@/lib/compliance";
import {
  parseSpreadsheetBuffer,
  validateAndMapImportRows,
} from "@/lib/contacts-import";
import { normalizeEmail, normalizePhone } from "@/lib/utils";

describe("Stage 1: Auth, Contacts, Import & Compliance", () => {
  it("hashes and verifies passwords and signs JWT session tokens", async () => {
    const hash = await hashPassword("SuperSecret123!");
    expect(await verifyPassword("SuperSecret123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);

    const token = await createSessionToken({
      userId: "user_1",
      email: "owner@example.com",
      name: "Owner",
    });
    const payload = await verifySessionToken(token);
    expect(payload).toEqual({
      userId: "user_1",
      email: "owner@example.com",
      name: "Owner",
    });
    expect(await verifySessionToken("invalid.token.value")).toBeNull();
  });

  it("normalizes phones and emails accurately", () => {
    expect(normalizePhone("9876543210", "+91")).toBe("+919876543210");
    expect(normalizePhone("+1 (415) 555-2671")).toBe("+14155552671");
    expect(normalizePhone("123")).toBeNull();

    expect(normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
  });

  it("enforces channel consent and global suppression list", () => {
    const contacts = [
      {
        id: "c1",
        email: "valid@example.com",
        phone: "+919876543210",
        firstName: "Valid",
        lastName: "User",
        city: "Mumbai",
        country: "India",
        tags: ["vip"],
        customFields: {},
        consents: [
          {
            channel: "EMAIL" as const,
            consented: true,
            source: "signup_form",
            consentedAt: new Date("2026-01-01"),
            revokedAt: null,
          },
          {
            channel: "WHATSAPP" as const,
            consented: true,
            source: "widget",
            consentedAt: new Date("2026-01-01"),
            revokedAt: null,
          },
        ],
      },
      {
        id: "c2",
        email: "noconsent@example.com",
        phone: "+919876543211",
        firstName: "No",
        lastName: "Consent",
        city: "Delhi",
        country: "India",
        tags: [],
        customFields: {},
        consents: [
          {
            channel: "EMAIL" as const,
            consented: true,
            source: "signup_form",
            consentedAt: new Date("2026-01-01"),
            revokedAt: null,
          },
        ],
      },
      {
        id: "c3",
        email: "suppressed@example.com",
        phone: "+919876543212",
        firstName: "Suppressed",
        lastName: "User",
        city: "Pune",
        country: "India",
        tags: [],
        customFields: {},
        consents: [
          {
            channel: "EMAIL" as const,
            consented: true,
            source: "csv_import",
            consentedAt: new Date("2026-01-01"),
            revokedAt: null,
          },
        ],
      },
      {
        id: "c4",
        email: "revoked@example.com",
        phone: "+919876543213",
        firstName: "Revoked",
        lastName: "User",
        city: "Bangalore",
        country: "India",
        tags: [],
        customFields: {},
        consents: [
          {
            channel: "EMAIL" as const,
            consented: false,
            source: "signup_form",
            consentedAt: new Date("2026-01-01"),
            revokedAt: new Date("2026-02-01"),
          },
        ],
      },
    ];

    const suppressions = [
      {
        channel: "EMAIL" as const,
        value: "suppressed@example.com",
        reason: "BOUNCED" as const,
      },
      {
        channel: "ALL" as const,
        value: "+919876543212",
        reason: "STOP_KEYWORD" as const,
      },
    ];

    const emailEval = evaluateRecipientEligibility(contacts, suppressions, "EMAIL");
    expect(emailEval.eligible.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(emailEval.skippedSuppressed).toBe(1);
    expect(emailEval.skippedNoConsent).toBe(1);

    const waEval = evaluateRecipientEligibility(contacts, suppressions, "WHATSAPP");
    expect(waEval.eligible.map((c) => c.id)).toEqual(["c1"]);
    expect(waEval.skippedNoConsent).toBe(2);
    expect(waEval.skippedSuppressed).toBe(1);
  });

  it("detects STOP and opt-out keywords", () => {
    expect(isOptOutKeyword("STOP")).toBe(true);
    expect(isOptOutKeyword(" stop ")).toBe(true);
    expect(isOptOutKeyword("Unsubscribe")).toBe(true);
    expect(isOptOutKeyword("Tell me more about pricing")).toBe(false);
  });

  it("filters contacts using segment rules", () => {
    const contact = {
      firstName: "Aarav",
      lastName: "Mehta",
      email: "aarav@example.com",
      phone: "+919876543210",
      city: "Mumbai",
      country: "India",
      tags: ["VIP", "BlackFriday"],
      customFields: { plan: "Pro" },
    };

    expect(matchesSegmentRules(contact, { tags: ["vip"], city: "mumbai" })).toBe(true);
    expect(matchesSegmentRules(contact, { city: "Delhi" })).toBe(false);
    expect(
      matchesSegmentRules(contact, { customFieldKey: "plan", customFieldValue: "pro" })
    ).toBe(true);
  });

  it("parses CSV and XLSX files and detects duplicates & invalid contacts", async () => {
    const csv = [
      "First Name,Last Name,Email,Phone,City,Tags,Plan",
      "Riya,Sharma,riya@example.com,9876543210,Delhi,vip,Enterprise",
      "Dup,InFile,riya@example.com,9876543219,Mumbai,lead,Free",
      "Bad,Email,invalid-email,9876543218,Pune,lead,Free",
      "Existing,User,existing@example.com,9876543217,Chennai,lead,Pro",
    ].join("\n");

    const parsedCsv = await parseSpreadsheetBuffer(Buffer.from(csv), "contacts.csv");
    expect(parsedCsv.headers).toContain("First Name");
    expect(parsedCsv.rows).toHaveLength(4);

    const summary = validateAndMapImportRows({
      rows: parsedCsv.rows,
      mapping: {
        firstName: "First Name",
        lastName: "Last Name",
        email: "Email",
        phone: "Phone",
        city: "City",
        tags: "Tags",
        customFields: ["Plan"],
      },
      defaultConsentSource: "website_checkout",
      defaultConsentChannels: ["EMAIL", "WHATSAPP"],
      existingEmails: new Set(["existing@example.com"]),
      existingPhones: new Set(),
    });

    expect(summary.validRows).toHaveLength(1);
    expect(summary.validRows[0].email).toBe("riya@example.com");
    expect(summary.validRows[0].phone).toBe("+919876543210");
    expect(summary.validRows[0].customFields).toEqual({ Plan: "Enterprise" });
    expect(summary.duplicateRows).toHaveLength(2);
    expect(summary.invalidRows).toHaveLength(1);

    // Also test XLSX parsing
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Contacts");
    sheet.addRow(["firstName", "email", "phone"]);
    sheet.addRow(["Karan", "karan@example.com", "+919111222333"]);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsedXlsx = await parseSpreadsheetBuffer(xlsxBuf, "contacts.xlsx");
    expect(parsedXlsx.headers).toEqual(["firstName", "email", "phone"]);
    expect(parsedXlsx.rows[0].email).toBe("karan@example.com");
  });
});

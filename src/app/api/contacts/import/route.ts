import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  ColumnMapping,
  parseSpreadsheetBuffer,
  validateAndMapImportRows,
} from "@/lib/contacts-import";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";
import { Prisma } from "@prisma/client";

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const mode = (formData.get("mode") as string) || "preview"; // "preview" | "commit"
    const mappingRaw = formData.get("mapping") as string | null;
    const defaultConsentSource =
      (formData.get("consentSource") as string) || "csv_import";
    const defaultChannelsRaw =
      (formData.get("consentChannels") as string) || '["EMAIL","WHATSAPP"]';
    const attestOptIn = formData.get("attestOptIn") === "true";

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const { headers, rows } = await parseSpreadsheetBuffer(buffer, file.name);

    if (mode === "preview") {
      return NextResponse.json({
        headers,
        totalRows: rows.length,
        sampleRows: rows.slice(0, 5),
      });
    }

    if (!attestOptIn) {
      return NextResponse.json(
        {
          error:
            "Acceptable Use compliance: You must confirm that all imported contacts gave explicit opt-in consent and are not from a purchased or scraped list.",
        },
        { status: 400 }
      );
    }

    const mapping: ColumnMapping = mappingRaw ? JSON.parse(mappingRaw) : {};
    const defaultConsentChannels = JSON.parse(defaultChannelsRaw) as Array<
      "EMAIL" | "WHATSAPP"
    >;

    const existingContacts = await prisma.contact.findMany({
      where: { workspaceId: ctx.workspace.id },
      select: { email: true, phone: true },
    });

    const existingEmails = new Set(
      existingContacts.map((c) => c.email).filter((e): e is string => Boolean(e))
    );
    const existingPhones = new Set(
      existingContacts.map((c) => c.phone).filter((p): p is string => Boolean(p))
    );

    const summary = validateAndMapImportRows({
      rows,
      mapping,
      defaultConsentSource,
      defaultConsentChannels,
      existingEmails,
      existingPhones,
    });

    let importedCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const row of summary.validRows) {
        const contact = await tx.contact.create({
          data: {
            workspaceId: ctx.workspace.id,
            firstName: row.firstName,
            lastName: row.lastName,
            email: row.email,
            phone: row.phone,
            city: row.city,
            country: row.country,
            tags: row.tags,
            customFields: row.customFields as Prisma.InputJsonValue,
          },
        });

        for (const ch of row.consentChannels) {
          await tx.contactConsent.create({
            data: {
              workspaceId: ctx.workspace.id,
              contactId: contact.id,
              channel: ch,
              consented: true,
              source: row.consentSource,
              consentedAt: row.consentTimestamp,
              proofMetadata: { importFileName: file.name },
            },
          });
        }
        importedCount++;
      }
    });

    if (importedCount > 0) {
      await updateOnboardingStep(ctx.workspace.id, "contactsImported", true);
    }

    await recordAuditLog({
      workspaceId: ctx.workspace.id,
      userId: ctx.user.id,
      action: "CONTACTS_IMPORTED",
      resourceType: "Contact",
      details: {
        fileName: file.name,
        importedCount,
        invalidCount: summary.invalidRows.length,
        duplicateCount: summary.duplicateRows.length,
        consentSource: defaultConsentSource,
      },
    });

    return NextResponse.json({
      importedCount,
      invalidCount: summary.invalidRows.length,
      duplicateCount: summary.duplicateRows.length,
      invalidRows: summary.invalidRows.slice(0, 25),
      duplicateRows: summary.duplicateRows.slice(0, 25),
    });
  } catch (error) {
    console.error("Import error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to import contacts" },
      { status: 400 }
    );
  }
}

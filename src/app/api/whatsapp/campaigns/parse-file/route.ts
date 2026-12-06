import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { parseSpreadsheetBuffer } from "@/lib/contacts-import";
import { normalizePhone } from "@/lib/utils";

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { headers, rows } = await parseSpreadsheetBuffer(buffer, file.name);

    // Auto-detect phone, name, city columns
    const phoneCol =
      headers.find((h) => /phone|mobile|whatsapp|number|contact/i.test(h)) ||
      headers[0];
    const firstCol = headers.find((h) => /first|name/i.test(h));
    const lastCol = headers.find((h) => /last/i.test(h));
    const cityCol = headers.find((h) => /city|location/i.test(h));

    const contacts: Array<{
      phone: string;
      firstName: string;
      lastName: string;
      city: string | null;
    }> = [];
    const seen = new Set<string>();
    let invalidCount = 0;
    let duplicateCount = 0;

    for (const row of rows) {
      const rawPhone = phoneCol ? row[phoneCol] : "";
      const phone = normalizePhone(rawPhone);
      if (!phone) {
        invalidCount++;
        continue;
      }
      if (seen.has(phone)) {
        duplicateCount++;
        continue;
      }
      seen.add(phone);

      let firstName = firstCol ? row[firstCol] || "" : "";
      let lastName = lastCol ? row[lastCol] || "" : "";
      if (!lastCol && firstName.includes(" ")) {
        const parts = firstName.split(/\s+/);
        firstName = parts[0] || "";
        lastName = parts.slice(1).join(" ");
      }

      contacts.push({
        phone,
        firstName,
        lastName,
        city: cityCol ? row[cityCol] || null : null,
      });
    }

    return NextResponse.json({
      fileName: file.name,
      headers,
      detectedPhoneColumn: phoneCol,
      totalRows: rows.length,
      contacts,
      validCount: contacts.length,
      invalidCount,
      duplicateCount,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to parse Excel/CSV file",
      },
      { status: 400 }
    );
  }
}

import Papa from "papaparse";
import ExcelJS from "exceljs";
import { normalizeEmail, normalizePhone } from "@/lib/utils";

export interface ColumnMapping {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  city?: string;
  country?: string;
  tags?: string;
  consentSource?: string;
  consentTimestamp?: string;
  consentChannel?: string;
  customFields?: string[];
}

export interface ParsedImportRow {
  rowIndex: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  country: string | null;
  tags: string[];
  customFields: Record<string, string>;
  consentSource: string;
  consentTimestamp: Date;
  consentChannels: Array<"EMAIL" | "WHATSAPP">;
  error?: string;
}

export interface ImportValidationSummary {
  validRows: ParsedImportRow[];
  invalidRows: Array<{ rowIndex: number; raw: Record<string, string>; reason: string }>;
  duplicateRows: Array<{ rowIndex: number; identifier: string; reason: string }>;
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = buffer.toString("utf-8");
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    const headers = parsed.meta.fields || [];
    const rows = parsed.data.map((row) => {
      const cleaned: Record<string, string> = {};
      for (const h of headers) {
        cleaned[h] = row[h] !== undefined && row[h] !== null ? String(row[h]).trim() : "";
      }
      return cleaned;
    });
    return { headers, rows };
  }

  if (lower.endsWith(".xlsx")) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      return { headers: [], rows: [] };
    }

    const headers: string[] = [];
    const rows: Record<string, string>[] = [];

    worksheet.eachRow((row, rowNumber) => {
      const values = row.values as Array<unknown>;
      if (rowNumber === 1) {
        for (let i = 1; i < values.length; i++) {
          const val = values[i];
          headers.push(val ? String(val).trim() : `column_${i}`);
        }
      } else {
        const obj: Record<string, string> = {};
        let hasData = false;
        for (let i = 0; i < headers.length; i++) {
          const cell = values[i + 1];
          let str = "";
          if (cell !== undefined && cell !== null) {
            if (typeof cell === "object" && "text" in (cell as Record<string, unknown>)) {
              str = String((cell as { text: unknown }).text ?? "").trim();
            } else {
              str = String(cell).trim();
            }
          }
          if (str) hasData = true;
          obj[headers[i]] = str;
        }
        if (hasData) rows.push(obj);
      }
    });

    return { headers, rows };
  }

  throw new Error("Unsupported file format. Please upload a .csv or .xlsx file.");
}

export function validateAndMapImportRows(params: {
  rows: Record<string, string>[];
  mapping: ColumnMapping;
  defaultConsentSource: string;
  defaultConsentChannels: Array<"EMAIL" | "WHATSAPP">;
  existingEmails: Set<string>;
  existingPhones: Set<string>;
  defaultCountryCode?: string;
}): ImportValidationSummary {
  const {
    rows,
    mapping,
    defaultConsentSource,
    defaultConsentChannels,
    existingEmails,
    existingPhones,
    defaultCountryCode = "+91",
  } = params;

  const validRows: ParsedImportRow[] = [];
  const invalidRows: Array<{ rowIndex: number; raw: Record<string, string>; reason: string }> = [];
  const duplicateRows: Array<{ rowIndex: number; identifier: string; reason: string }> = [];

  const seenEmailsInFile = new Set<string>();
  const seenPhonesInFile = new Set<string>();

  rows.forEach((raw, idx) => {
    const rowIndex = idx + 2; // +2 for 1-based + header row
    const rawEmail = mapping.email ? raw[mapping.email] : undefined;
    const rawPhone = mapping.phone ? raw[mapping.phone] : undefined;

    const email = rawEmail ? normalizeEmail(rawEmail) : null;
    const phone = rawPhone ? normalizePhone(rawPhone, defaultCountryCode) : null;

    if (rawEmail && rawEmail.trim() && !email) {
      invalidRows.push({
        rowIndex,
        raw,
        reason: `Invalid email address: "${rawEmail}"`,
      });
      return;
    }

    if (rawPhone && rawPhone.trim() && !phone) {
      invalidRows.push({
        rowIndex,
        raw,
        reason: `Invalid phone number (must be 8-15 digits): "${rawPhone}"`,
      });
      return;
    }

    if (!email && !phone) {
      invalidRows.push({
        rowIndex,
        raw,
        reason: "Missing both email and phone number",
      });
      return;
    }

    if (email && (existingEmails.has(email) || seenEmailsInFile.has(email))) {
      duplicateRows.push({
        rowIndex,
        identifier: email,
        reason: existingEmails.has(email)
          ? "Duplicate email already exists in workspace"
          : "Duplicate email within uploaded file",
      });
      return;
    }

    if (phone && (existingPhones.has(phone) || seenPhonesInFile.has(phone))) {
      duplicateRows.push({
        rowIndex,
        identifier: phone,
        reason: existingPhones.has(phone)
          ? "Duplicate phone already exists in workspace"
          : "Duplicate phone within uploaded file",
      });
      return;
    }

    const consentSource =
      (mapping.consentSource && raw[mapping.consentSource]?.trim()) ||
      defaultConsentSource.trim();

    if (!consentSource) {
      invalidRows.push({
        rowIndex,
        raw,
        reason: "Missing recorded consent source (compliance requirement)",
      });
      return;
    }

    let consentTimestamp = new Date();
    if (mapping.consentTimestamp && raw[mapping.consentTimestamp]?.trim()) {
      const parsedDate = new Date(raw[mapping.consentTimestamp].trim());
      if (isNaN(parsedDate.getTime())) {
        invalidRows.push({
          rowIndex,
          raw,
          reason: `Invalid consent timestamp: "${raw[mapping.consentTimestamp]}"`,
        });
        return;
      }
      consentTimestamp = parsedDate;
    }

    let consentChannels: Array<"EMAIL" | "WHATSAPP"> = [...defaultConsentChannels];
    if (mapping.consentChannel && raw[mapping.consentChannel]?.trim()) {
      const rawCh = raw[mapping.consentChannel].toUpperCase();
      const parsedCh: Array<"EMAIL" | "WHATSAPP"> = [];
      if (rawCh.includes("EMAIL") || rawCh.includes("ALL") || rawCh.includes("BOTH")) {
        parsedCh.push("EMAIL");
      }
      if (rawCh.includes("WHATSAPP") || rawCh.includes("ALL") || rawCh.includes("BOTH")) {
        parsedCh.push("WHATSAPP");
      }
      if (parsedCh.length > 0) consentChannels = parsedCh;
    }

    // Filter channels to those with valid address/phone present
    consentChannels = consentChannels.filter((ch) =>
      ch === "EMAIL" ? Boolean(email) : Boolean(phone)
    );

    if (consentChannels.length === 0) {
      invalidRows.push({
        rowIndex,
        raw,
        reason: "Contact lacks an email/phone matching the selected consent channels",
      });
      return;
    }

    if (email) seenEmailsInFile.add(email);
    if (phone) seenPhonesInFile.add(phone);

    const tags =
      mapping.tags && raw[mapping.tags]
        ? raw[mapping.tags]
            .split(/[,;|]/)
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

    const customFields: Record<string, string> = {};
    if (mapping.customFields) {
      for (const col of mapping.customFields) {
        if (raw[col] !== undefined && raw[col] !== "") {
          customFields[col] = raw[col];
        }
      }
    }

    validRows.push({
      rowIndex,
      firstName: (mapping.firstName ? raw[mapping.firstName] : "") || "",
      lastName: (mapping.lastName ? raw[mapping.lastName] : "") || "",
      email,
      phone,
      city: mapping.city && raw[mapping.city] ? raw[mapping.city] : null,
      country: mapping.country && raw[mapping.country] ? raw[mapping.country] : null,
      tags,
      customFields,
      consentSource,
      consentTimestamp,
      consentChannels,
    });
  });

  return { validRows, invalidRows, duplicateRows };
}

import { normalizePhone } from "@/lib/utils";

export interface ParsedPastedContact {
  phone: string;
  firstName: string;
  lastName: string;
  city: string | null;
}

export interface PastedParseResult {
  valid: ParsedPastedContact[];
  invalid: Array<{ raw: string; reason: string }>;
  duplicates: number;
}

/**
 * Parses pasted phone numbers in formats like:
 * - +919876543210
 * - 9876543210, Riya
 * - +14155550101, Liam, San Francisco
 * - comma or newline separated numbers
 */
export function parsePastedNumbers(
  rawText: string,
  defaultCountryCode = "+91"
): PastedParseResult {
  const valid: ParsedPastedContact[] = [];
  const invalid: Array<{ raw: string; reason: string }> = [];
  const seen = new Set<string>();
  let duplicates = 0;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    // Check if the line is just multiple numbers separated by commas/semicolons/spaces
    const parts = line.split(/[,;\t]+/).map((p) => p.trim()).filter(Boolean);

    // If every token looks like a phone number, treat all tokens as separate numbers
    const allTokensAreNumbers =
      parts.length > 1 &&
      parts.every((p) => /^[\d+\s()-]{6,}$/.test(p));

    if (allTokensAreNumbers) {
      for (const token of parts) {
        const phone = normalizePhone(token, defaultCountryCode);
        if (!phone) {
          invalid.push({ raw: token, reason: "Invalid phone number (8-15 digits required)" });
          continue;
        }
        if (seen.has(phone)) {
          duplicates++;
          continue;
        }
        seen.add(phone);
        valid.push({ phone, firstName: "", lastName: "", city: null });
      }
      continue;
    }

    // Otherwise treat first column as phone (or find phone column), remaining columns as name/city
    const rawPhone = parts[0] || line;
    const phone = normalizePhone(rawPhone, defaultCountryCode);
    if (!phone) {
      invalid.push({ raw: line, reason: "Invalid phone number (8-15 digits required)" });
      continue;
    }
    if (seen.has(phone)) {
      duplicates++;
      continue;
    }
    seen.add(phone);

    const nameFull = parts[1] || "";
    const nameParts = nameFull.split(/\s+/).filter(Boolean);
    valid.push({
      phone,
      firstName: nameParts[0] || "",
      lastName: nameParts.slice(1).join(" "),
      city: parts[2] || null,
    });
  }

  return { valid, invalid, duplicates };
}

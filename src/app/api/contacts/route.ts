import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { normalizeEmail, normalizePhone } from "@/lib/utils";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";
import { Prisma } from "@prisma/client";

const createContactSchema = z.object({
  firstName: z.string().max(100).optional().default(""),
  lastName: z.string().max(100).optional().default(""),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  tags: z.array(z.string()).optional().default([]),
  customFields: z.record(z.unknown()).optional().default({}),
  consent: z.object({
    source: z.string().min(2, "Consent source is required"),
    channels: z.array(z.enum(["EMAIL", "WHATSAPP"])).min(1, "Select at least one consented channel"),
    consentedAt: z.string().optional(),
  }),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() || "";
  const channel = searchParams.get("channel"); // EMAIL | WHATSAPP
  const tag = searchParams.get("tag");
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || "50")));

  const where: Prisma.ContactWhereInput = {
    workspaceId: ctx.workspace.id,
  };

  if (search) {
    where.OR = [
      { firstName: { contains: search, mode: "insensitive" } },
      { lastName: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
      { city: { contains: search, mode: "insensitive" } },
    ];
  }

  if (tag) {
    where.tags = { has: tag };
  }

  if (channel === "EMAIL" || channel === "WHATSAPP") {
    where.consents = {
      some: {
        channel,
        consented: true,
        revokedAt: null,
      },
    };
  }

  const [contacts, total, suppressions] = await Promise.all([
    prisma.contact.findMany({
      where,
      include: { consents: true },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.contact.count({ where }),
    prisma.suppressionEntry.findMany({
      where: { workspaceId: ctx.workspace.id },
      select: { value: true, channel: true, reason: true },
    }),
  ]);

  const suppressionMap = new Map<string, { channel: string; reason: string }>();
  for (const s of suppressions) {
    suppressionMap.set(`${s.channel}:${s.value.toLowerCase()}`, {
      channel: s.channel,
      reason: s.reason,
    });
  }

  const enriched = contacts.map((c) => {
    const emailSup = c.email
      ? suppressionMap.get(`EMAIL:${c.email.toLowerCase()}`) ||
        suppressionMap.get(`ALL:${c.email.toLowerCase()}`)
      : undefined;
    const phoneSup = c.phone
      ? suppressionMap.get(`WHATSAPP:${c.phone.toLowerCase()}`) ||
        suppressionMap.get(`ALL:${c.phone.toLowerCase()}`)
      : undefined;
    return {
      ...c,
      suppressed: Boolean(emailSup || phoneSup),
      suppressionReason: emailSup?.reason || phoneSup?.reason || null,
    };
  });

  return NextResponse.json({
    contacts: enriched,
    total,
    page,
    pageSize,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const email = parsed.data.email ? normalizeEmail(parsed.data.email) : null;
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;

  if (parsed.data.email && !email) {
    return NextResponse.json({ error: "Invalid email format" }, { status: 400 });
  }
  if (parsed.data.phone && !phone) {
    return NextResponse.json(
      { error: "Invalid phone number (must be 8-15 digits)" },
      { status: 400 }
    );
  }
  if (!email && !phone) {
    return NextResponse.json(
      { error: "At least one of email or phone is required" },
      { status: 400 }
    );
  }

  // Enforce that consent channels match provided identifiers
  for (const ch of parsed.data.consent.channels) {
    if (ch === "EMAIL" && !email) {
      return NextResponse.json(
        { error: "Email address is required when recording EMAIL consent" },
        { status: 400 }
      );
    }
    if (ch === "WHATSAPP" && !phone) {
      return NextResponse.json(
        { error: "Phone number is required when recording WHATSAPP consent" },
        { status: 400 }
      );
    }
  }

  // Duplicate check
  if (email || phone) {
    const orConds: Prisma.ContactWhereInput[] = [];
    if (email) orConds.push({ email });
    if (phone) orConds.push({ phone });

    const duplicate = await prisma.contact.findFirst({
      where: {
        workspaceId: ctx.workspace.id,
        OR: orConds,
      },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "A contact with this email or phone already exists in the workspace" },
        { status: 409 }
      );
    }
  }

  const consentedAt = parsed.data.consent.consentedAt
    ? new Date(parsed.data.consent.consentedAt)
    : new Date();

  const contact = await prisma.$transaction(async (tx) => {
    const created = await tx.contact.create({
      data: {
        workspaceId: ctx.workspace.id,
        firstName: parsed.data.firstName.trim(),
        lastName: parsed.data.lastName.trim(),
        email,
        phone,
        city: parsed.data.city?.trim() || null,
        country: parsed.data.country?.trim() || null,
        tags: parsed.data.tags.map((t) => t.trim()).filter(Boolean),
        customFields: parsed.data.customFields as Prisma.InputJsonValue,
      },
    });

    for (const channel of parsed.data.consent.channels) {
      await tx.contactConsent.create({
        data: {
          workspaceId: ctx.workspace.id,
          contactId: created.id,
          channel,
          consented: true,
          source: parsed.data.consent.source.trim(),
          consentedAt,
        },
      });
    }

    return tx.contact.findUnique({
      where: { id: created.id },
      include: { consents: true },
    });
  });

  await updateOnboardingStep(ctx.workspace.id, "contactsImported", true);
  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "CONTACT_CREATED",
    resourceType: "Contact",
    resourceId: contact?.id,
    details: {
      channels: parsed.data.consent.channels,
      consentSource: parsed.data.consent.source,
    },
  });

  return NextResponse.json({ contact }, { status: 201 });
}

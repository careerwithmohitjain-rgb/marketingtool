import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { normalizeEmail, normalizePhone } from "@/lib/utils";
import { Prisma } from "@prisma/client";

const updateContactSchema = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  tags: z.array(z.string()).optional(),
  customFields: z.record(z.unknown()).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const contact = await prisma.contact.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
    include: { consents: true },
  });

  if (!contact) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }

  return NextResponse.json({ contact });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const existing = await prisma.contact.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }

  const body = await request.json();
  const parsed = updateContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const email =
    parsed.data.email !== undefined
      ? parsed.data.email
        ? normalizeEmail(parsed.data.email)
        : null
      : existing.email;

  const phone =
    parsed.data.phone !== undefined
      ? parsed.data.phone
        ? normalizePhone(parsed.data.phone)
        : null
      : existing.phone;

  const updated = await prisma.contact.update({
    where: { id: existing.id },
    data: {
      firstName: parsed.data.firstName?.trim() ?? existing.firstName,
      lastName: parsed.data.lastName?.trim() ?? existing.lastName,
      email,
      phone,
      city: parsed.data.city !== undefined ? parsed.data.city : existing.city,
      country:
        parsed.data.country !== undefined ? parsed.data.country : existing.country,
      tags: parsed.data.tags ?? existing.tags,
      customFields:
        (parsed.data.customFields as Prisma.InputJsonValue | undefined) ??
        (existing.customFields as Prisma.InputJsonValue),
    },
    include: { consents: true },
  });

  return NextResponse.json({ contact: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const existing = await prisma.contact.findFirst({
    where: { id, workspaceId: ctx.workspace.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }

  await prisma.contact.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}

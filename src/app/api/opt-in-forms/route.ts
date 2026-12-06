import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { slugify } from "@/lib/utils";
import { Prisma } from "@prisma/client";

const createFormSchema = z.object({
  name: z.string().min(2).max(100),
  heading: z.string().min(2).max(150),
  description: z.string().max(500).optional(),
  channels: z.array(z.enum(["EMAIL", "WHATSAPP"])).min(1),
  fields: z.array(z.string()).default(["firstName", "lastName", "email", "phone", "city"]),
  consentText: z.string().min(10).max(500),
  primaryColor: z.string().default("#2563eb"),
  redirectUrl: z.string().url().optional().or(z.literal("")),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const forms = await prisma.optInForm.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ forms });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const slug = `${slugify(parsed.data.name) || "form"}-${Math.random().toString(36).slice(2, 7)}`;

  const form = await prisma.optInForm.create({
    data: {
      workspaceId: ctx.workspace.id,
      name: parsed.data.name.trim(),
      slug,
      heading: parsed.data.heading.trim(),
      description: parsed.data.description?.trim() || null,
      channels: parsed.data.channels,
      fields: parsed.data.fields as Prisma.InputJsonValue,
      consentText: parsed.data.consentText.trim(),
      primaryColor: parsed.data.primaryColor,
      redirectUrl: parsed.data.redirectUrl || null,
    },
  });

  return NextResponse.json({ form }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  await prisma.optInForm.deleteMany({
    where: { id, workspaceId: ctx.workspace.id },
  });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { compileBlocksToHtml, EmailBlock } from "@/lib/email-builder";
import { Prisma } from "@prisma/client";

const templateSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2).max(120),
  subject: z.string().max(200).optional().default(""),
  previewText: z.string().max(200).optional().nullable(),
  blocks: z.array(z.record(z.unknown())).optional().default([]),
  htmlContent: z.string().optional(),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const templates = await prisma.emailTemplate.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ templates });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = templateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const blocks = parsed.data.blocks as unknown as EmailBlock[];
  const htmlContent =
    parsed.data.htmlContent?.trim() ||
    compileBlocksToHtml(blocks, parsed.data.previewText || undefined);

  if (parsed.data.id) {
    const existing = await prisma.emailTemplate.findFirst({
      where: { id: parsed.data.id, workspaceId: ctx.workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Template not found" }, { status: 404 });
    }
    const updated = await prisma.emailTemplate.update({
      where: { id: existing.id },
      data: {
        name: parsed.data.name.trim(),
        subject: parsed.data.subject,
        previewText: parsed.data.previewText || null,
        blocks: blocks as unknown as Prisma.InputJsonValue,
        htmlContent,
      },
    });
    return NextResponse.json({ template: updated });
  }

  const template = await prisma.emailTemplate.create({
    data: {
      workspaceId: ctx.workspace.id,
      name: parsed.data.name.trim(),
      subject: parsed.data.subject,
      previewText: parsed.data.previewText || null,
      blocks: blocks as unknown as Prisma.InputJsonValue,
      htmlContent,
    },
  });

  return NextResponse.json({ template }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  await prisma.emailTemplate.deleteMany({
    where: { id, workspaceId: ctx.workspace.id },
  });

  return NextResponse.json({ ok: true });
}

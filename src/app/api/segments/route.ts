import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  evaluateRecipientEligibility,
  matchesSegmentRules,
  SegmentFilterRules,
} from "@/lib/compliance";
import { Prisma } from "@prisma/client";

const createSegmentSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(300).optional(),
  channel: z.enum(["WHATSAPP", "EMAIL", "ALL"]).default("ALL"),
  filterRules: z.object({
    tags: z.array(z.string()).optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    search: z.string().optional(),
    customFieldKey: z.string().optional(),
    customFieldValue: z.string().optional(),
  }),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [segments, contacts, suppressions] = await Promise.all([
    prisma.segment.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.contact.findMany({
      where: { workspaceId: ctx.workspace.id },
      include: { consents: true },
    }),
    prisma.suppressionEntry.findMany({
      where: { workspaceId: ctx.workspace.id },
    }),
  ]);

  const enriched = segments.map((seg) => {
    const rules = (seg.filterRules as SegmentFilterRules) || {};
    const matched = contacts.filter((c) => matchesSegmentRules(c, rules));
    const eligibilityContacts = matched.map((c) => ({
      ...c,
      customFields: (c.customFields as Record<string, unknown>) || {},
    }));

    const emailEligible =
      seg.channel === "WHATSAPP"
        ? 0
        : evaluateRecipientEligibility(eligibilityContacts, suppressions, "EMAIL").eligible
            .length;
    const whatsappEligible =
      seg.channel === "EMAIL"
        ? 0
        : evaluateRecipientEligibility(eligibilityContacts, suppressions, "WHATSAPP")
            .eligible.length;

    return {
      ...seg,
      matchedTotal: matched.length,
      emailEligibleCount: emailEligible,
      whatsappEligibleCount: whatsappEligible,
    };
  });

  return NextResponse.json({ segments: enriched });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createSegmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const contacts = await prisma.contact.findMany({
    where: { workspaceId: ctx.workspace.id },
  });
  const matchedCount = contacts.filter((c) =>
    matchesSegmentRules(c, parsed.data.filterRules)
  ).length;

  const segment = await prisma.segment.create({
    data: {
      workspaceId: ctx.workspace.id,
      name: parsed.data.name.trim(),
      description: parsed.data.description?.trim() || null,
      channel: parsed.data.channel,
      filterRules: parsed.data.filterRules as Prisma.InputJsonValue,
      contactCountCache: matchedCount,
    },
  });

  return NextResponse.json({ segment }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  await prisma.segment.deleteMany({
    where: { id, workspaceId: ctx.workspace.id },
  });
  return NextResponse.json({ ok: true });
}

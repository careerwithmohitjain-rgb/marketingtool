import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import {
  fetchTemplatesFromMeta,
  submitTemplateToMeta,
} from "@/lib/whatsapp-cloud";
import {
  Prisma,
  WhatsAppHeaderType,
  WhatsAppTemplateCategory,
  WhatsAppTemplateStatus,
} from "@prisma/client";

const buttonSchema = z.object({
  type: z.enum(["QUICK_REPLY", "URL", "PHONE_NUMBER"]),
  text: z.string().min(1).max(25),
  url: z.string().optional(),
  phone_number: z.string().optional(),
});

const createTemplateSchema = z.object({
  name: z
    .string()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9_]+$/, "Template name must be lowercase alphanumeric and underscores"),
  category: z.enum(["MARKETING", "UTILITY", "AUTHENTICATION"]).default("MARKETING"),
  language: z.string().min(2).max(20).default("en_US"),
  headerType: z.enum(["NONE", "TEXT", "IMAGE", "VIDEO", "DOCUMENT"]).default("NONE"),
  headerContent: z.string().optional().nullable(),
  bodyText: z.string().min(5).max(1024),
  footerText: z.string().max(60).optional().nullable(),
  buttons: z.array(buttonSchema).max(3).default([]),
  submitToMeta: z.boolean().default(false),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const templates = await prisma.whatsAppTemplate.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ templates });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let status: WhatsAppTemplateStatus = "DRAFT";
  let metaTemplateId: string | null = null;

  if (parsed.data.submitToMeta) {
    const config = await prisma.whatsAppConfig.findUnique({
      where: { workspaceId: ctx.workspace.id },
    });
    if (!config) {
      return NextResponse.json(
        { error: "Connect your WhatsApp Business Cloud API credentials in Settings first" },
        { status: 400 }
      );
    }

    try {
      const metaRes = await submitTemplateToMeta({
        accessToken: config.accessToken,
        wabaId: config.wabaId,
        template: {
          name: parsed.data.name,
          category: parsed.data.category,
          language: parsed.data.language,
          headerType: parsed.data.headerType,
          headerContent: parsed.data.headerContent,
          bodyText: parsed.data.bodyText,
          footerText: parsed.data.footerText,
          buttons: parsed.data.buttons,
        },
      });
      metaTemplateId = metaRes.id;
      status =
        metaRes.status === "APPROVED"
          ? "APPROVED"
          : metaRes.status === "REJECTED"
            ? "REJECTED"
            : "PENDING";
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Failed to submit template to Meta",
        },
        { status: 400 }
      );
    }
  }

  const template = await prisma.whatsAppTemplate.create({
    data: {
      workspaceId: ctx.workspace.id,
      metaTemplateId,
      name: parsed.data.name,
      category: parsed.data.category,
      language: parsed.data.language,
      status,
      headerType: parsed.data.headerType,
      headerContent: parsed.data.headerContent || null,
      bodyText: parsed.data.bodyText,
      footerText: parsed.data.footerText || null,
      buttons: parsed.data.buttons as Prisma.InputJsonValue,
      lastSyncedAt: parsed.data.submitToMeta ? new Date() : null,
    },
  });

  return NextResponse.json({ template }, { status: 201 });
}

export async function PATCH() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const config = await prisma.whatsAppConfig.findUnique({
    where: { workspaceId: ctx.workspace.id },
  });
  if (!config) {
    return NextResponse.json(
      { error: "WhatsApp Cloud API is not configured for this workspace" },
      { status: 400 }
    );
  }

  try {
    const remote = await fetchTemplatesFromMeta({
      accessToken: config.accessToken,
      wabaId: config.wabaId,
    });

    let syncedCount = 0;
    for (const rt of remote.data) {
      const mappedStatus: WhatsAppTemplateStatus =
        rt.status === "APPROVED"
          ? "APPROVED"
          : rt.status === "REJECTED"
            ? "REJECTED"
            : rt.status === "PAUSED"
              ? "PAUSED"
              : "PENDING";

      const mappedCat: WhatsAppTemplateCategory =
        rt.category === "UTILITY"
          ? "UTILITY"
          : rt.category === "AUTHENTICATION"
            ? "AUTHENTICATION"
            : "MARKETING";

      const headerComp = rt.components?.find((c) => c.type === "HEADER");
      const bodyComp = rt.components?.find((c) => c.type === "BODY");
      const footerComp = rt.components?.find((c) => c.type === "FOOTER");
      const buttonsComp = rt.components?.find((c) => c.type === "BUTTONS");

      const headerType: WhatsAppHeaderType =
        headerComp?.format === "IMAGE"
          ? "IMAGE"
          : headerComp?.format === "VIDEO"
            ? "VIDEO"
            : headerComp?.format === "DOCUMENT"
              ? "DOCUMENT"
              : headerComp?.format === "TEXT"
                ? "TEXT"
                : "NONE";

      await prisma.whatsAppTemplate.upsert({
        where: {
          workspaceId_name_language: {
            workspaceId: ctx.workspace.id,
            name: rt.name,
            language: rt.language,
          },
        },
        update: {
          metaTemplateId: rt.id,
          status: mappedStatus,
          rejectionReason: rt.rejected_reason || null,
          lastSyncedAt: new Date(),
        },
        create: {
          workspaceId: ctx.workspace.id,
          metaTemplateId: rt.id,
          name: rt.name,
          category: mappedCat,
          language: rt.language,
          status: mappedStatus,
          headerType,
          headerContent: headerComp?.text || null,
          bodyText: bodyComp?.text || rt.name,
          footerText: footerComp?.text || null,
          buttons: (buttonsComp?.buttons || []) as Prisma.InputJsonValue,
          rejectionReason: rt.rejected_reason || null,
          lastSyncedAt: new Date(),
        },
      });
      syncedCount++;
    }

    const templates = await prisma.whatsAppTemplate.findMany({
      where: { workspaceId: ctx.workspace.id },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({ syncedCount, templates });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Template sync failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  await prisma.whatsAppTemplate.deleteMany({
    where: { id, workspaceId: ctx.workspace.id },
  });

  return NextResponse.json({ ok: true });
}

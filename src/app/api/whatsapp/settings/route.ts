import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageWorkspace, getAuthContext } from "@/lib/auth";
import { verifyMetaPhoneNumber } from "@/lib/whatsapp-cloud";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";

const settingsSchema = z.object({
  accessToken: z.string().min(10),
  phoneNumberId: z.string().min(4),
  wabaId: z.string().min(4),
  messagingTier: z
    .enum(["TIER_250", "TIER_1K", "TIER_10K", "TIER_100K", "UNLIMITED"])
    .default("TIER_250"),
  skipRemoteVerify: z.boolean().optional().default(false),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const config = await prisma.whatsAppConfig.findUnique({
    where: { workspaceId: ctx.workspace.id },
  });

  if (!config) {
    return NextResponse.json({ config: null });
  }

  return NextResponse.json({
    config: {
      ...config,
      accessTokenMasked: `${config.accessToken.slice(0, 8)}...${config.accessToken.slice(-4)}`,
    },
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ error: "Only Owners or Admins can configure WhatsApp" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let displayPhoneNumber: string | null = null;
  let verifiedName: string | null = null;

  if (!parsed.data.skipRemoteVerify) {
    try {
      const metaInfo = await verifyMetaPhoneNumber({
        accessToken: parsed.data.accessToken.trim(),
        phoneNumberId: parsed.data.phoneNumberId.trim(),
      });
      displayPhoneNumber = metaInfo.display_phone_number || null;
      verifiedName = metaInfo.verified_name || null;
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Could not verify Meta WhatsApp Business Cloud credentials",
        },
        { status: 400 }
      );
    }
  }

  const config = await prisma.whatsAppConfig.upsert({
    where: { workspaceId: ctx.workspace.id },
    update: {
      accessToken: parsed.data.accessToken.trim(),
      phoneNumberId: parsed.data.phoneNumberId.trim(),
      wabaId: parsed.data.wabaId.trim(),
      messagingTier: parsed.data.messagingTier,
      displayPhoneNumber: displayPhoneNumber ?? undefined,
      verifiedName: verifiedName ?? undefined,
    },
    create: {
      workspaceId: ctx.workspace.id,
      accessToken: parsed.data.accessToken.trim(),
      phoneNumberId: parsed.data.phoneNumberId.trim(),
      wabaId: parsed.data.wabaId.trim(),
      messagingTier: parsed.data.messagingTier,
      displayPhoneNumber,
      verifiedName,
    },
  });

  await updateOnboardingStep(ctx.workspace.id, "whatsappConnected", true);
  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "WHATSAPP_CONFIGURED",
    resourceType: "WhatsAppConfig",
    resourceId: config.id,
    details: {
      phoneNumberId: config.phoneNumberId,
      wabaId: config.wabaId,
      messagingTier: config.messagingTier,
    },
  });

  return NextResponse.json({ config });
}

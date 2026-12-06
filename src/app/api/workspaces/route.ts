import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageWorkspace, getAuthContext, setSessionCookies, createSessionToken } from "@/lib/auth";
import { APP_CONFIG } from "@/lib/config";
import { slugify } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(100),
  physicalAddress: z.string().min(5).max(300).optional(),
  websiteUrl: z.string().url().optional().or(z.literal("")),
});

const updateWorkspaceSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  brandName: z.string().min(1).max(100).optional(),
  physicalAddress: z.string().min(5).max(300).optional(),
  websiteUrl: z.string().url().optional().or(z.literal("")),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return NextResponse.json({
    activeWorkspace: ctx.workspace,
    role: ctx.role,
    workspaces: ctx.memberships,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = createWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const slug = `${slugify(parsed.data.name) || "workspace"}-${Math.random().toString(36).slice(2, 7)}`;

  const ws = await prisma.$transaction(async (tx) => {
    const created = await tx.workspace.create({
      data: {
        name: parsed.data.name.trim(),
        slug,
        brandName: parsed.data.name.trim(),
        physicalAddress:
          parsed.data.physicalAddress?.trim() ||
          "123 Business Ave, Suite 100, San Francisco, CA 94105",
        websiteUrl: parsed.data.websiteUrl || null,
        creditBalance: 1000,
        isNewAccount: true,
        dailyWhatsAppLimit: APP_CONFIG.defaultDailyWhatsAppLimit,
        dailyEmailLimit: APP_CONFIG.defaultDailyEmailLimit,
        acceptableUseAcceptedAt: new Date(),
      },
    });
    await tx.workspaceMember.create({
      data: {
        workspaceId: created.id,
        userId: ctx.user.id,
        role: "OWNER",
      },
    });
    await tx.creditTransaction.create({
      data: {
        workspaceId: created.id,
        amount: 1000,
        balanceAfter: 1000,
        type: "BONUS",
        description: "New workspace starter credits",
      },
    });
    return created;
  });

  const token = await createSessionToken({
    userId: ctx.user.id,
    email: ctx.user.email,
    name: ctx.user.name,
  });
  await setSessionCookies(token, ws.id);

  await recordAuditLog({
    workspaceId: ws.id,
    userId: ctx.user.id,
    action: "WORKSPACE_CREATED",
    resourceType: "Workspace",
    resourceId: ws.id,
  });

  return NextResponse.json({ workspace: ws }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = updateWorkspaceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updated = await prisma.workspace.update({
    where: { id: ctx.workspace.id },
    data: {
      name: parsed.data.name?.trim(),
      brandName: parsed.data.brandName?.trim(),
      physicalAddress: parsed.data.physicalAddress?.trim(),
      websiteUrl: parsed.data.websiteUrl === "" ? null : parsed.data.websiteUrl,
    },
  });

  return NextResponse.json({ workspace: updated });
}

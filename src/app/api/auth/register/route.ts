import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createSessionToken,
  hashPassword,
  setSessionCookies,
} from "@/lib/auth";
import { APP_CONFIG } from "@/lib/config";
import { slugify } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  workspaceName: z.string().min(2).max(100).optional(),
  physicalAddress: z.string().min(5).max(300).optional(),
  acceptTerms: z.boolean().refine((v) => v === true, {
    message: "You must accept the Terms of Use, Privacy Policy, and Acceptable Use Policy",
  }),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const workspaceBaseName =
      parsed.data.workspaceName?.trim() || `${parsed.data.name}'s Workspace`;
    const baseSlug = slugify(workspaceBaseName) || "workspace";
    const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: parsed.data.name.trim(),
          email,
          passwordHash,
          emailVerifiedAt: new Date(),
        },
      });

      const workspace = await tx.workspace.create({
        data: {
          name: workspaceBaseName,
          slug: uniqueSlug,
          brandName: workspaceBaseName,
          physicalAddress:
            parsed.data.physicalAddress?.trim() ||
            "123 Business Ave, Suite 100, San Francisco, CA 94105",
          creditBalance: 1000,
          isNewAccount: true,
          dailyWhatsAppLimit: APP_CONFIG.defaultDailyWhatsAppLimit,
          dailyEmailLimit: APP_CONFIG.defaultDailyEmailLimit,
          acceptableUseAcceptedAt: new Date(),
        },
      });

      await tx.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: user.id,
          role: "OWNER",
        },
      });

      await tx.creditTransaction.create({
        data: {
          workspaceId: workspace.id,
          amount: 1000,
          balanceAfter: 1000,
          type: "BONUS",
          description: "Welcome starter credits",
        },
      });

      return { user, workspace };
    });

    const token = await createSessionToken({
      userId: result.user.id,
      email: result.user.email,
      name: result.user.name,
    });
    await setSessionCookies(token, result.workspace.id);

    await recordAuditLog({
      workspaceId: result.workspace.id,
      userId: result.user.id,
      action: "USER_REGISTERED",
      resourceType: "User",
      resourceId: result.user.id,
      details: { acceptableUseAccepted: true },
    });

    return NextResponse.json(
      {
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
        },
        workspace: {
          id: result.workspace.id,
          name: result.workspace.name,
          slug: result.workspace.slug,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Register error:", error);
    const isDbError =
      error instanceof Error &&
      (error.name === "PrismaClientInitializationError" ||
        error.message.includes("Can't reach database server"));
    return NextResponse.json(
      {
        error: isDbError
          ? "Database is not connected yet. Configure DATABASE_URL in .env and run npm run db:push && npm run db:seed."
          : "Failed to register account",
      },
      { status: isDbError ? 503 : 500 }
    );
  }
}

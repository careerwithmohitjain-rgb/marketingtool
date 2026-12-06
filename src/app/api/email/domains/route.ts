import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageWorkspace, getAuthContext } from "@/lib/auth";
import {
  checkDomainDnsVerification,
  DnsRecordSpec,
  provisionDomainRecords,
} from "@/lib/email-provider";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";
import { Prisma } from "@prisma/client";

const addDomainSchema = z.object({
  domain: z
    .string()
    .min(3)
    .max(200)
    .regex(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, "Enter a valid domain like mail.company.com"),
  provider: z.enum(["SES", "RESEND", "BREVO", "SENDGRID"]).default("SES"),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const domains = await prisma.emailDomain.findMany({
    where: { workspaceId: ctx.workspace.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ domains });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = addDomainSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cleanDomain = parsed.data.domain.trim().toLowerCase();
  const records = await provisionDomainRecords(cleanDomain, parsed.data.provider);

  const domainRecord = await prisma.emailDomain.upsert({
    where: {
      workspaceId_domain: {
        workspaceId: ctx.workspace.id,
        domain: cleanDomain,
      },
    },
    update: {
      provider: parsed.data.provider,
      spfRecord: records.spfRecord,
      dmarcRecord: records.dmarcRecord,
      dkimTokens: records.dkimTokens as unknown as Prisma.InputJsonValue,
      status: "PENDING",
    },
    create: {
      workspaceId: ctx.workspace.id,
      domain: cleanDomain,
      provider: parsed.data.provider,
      spfRecord: records.spfRecord,
      dmarcRecord: records.dmarcRecord,
      dkimTokens: records.dkimTokens as unknown as Prisma.InputJsonValue,
      status: "PENDING",
    },
  });

  await recordAuditLog({
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    action: "EMAIL_DOMAIN_ADDED",
    resourceType: "EmailDomain",
    resourceId: domainRecord.id,
    details: { domain: cleanDomain, provider: parsed.data.provider },
  });

  return NextResponse.json({ domain: domainRecord }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json()) as { id?: string; forceVerifyDemo?: boolean };
  if (!body.id) {
    return NextResponse.json({ error: "Domain id is required" }, { status: 400 });
  }

  const domainRecord = await prisma.emailDomain.findFirst({
    where: { id: body.id, workspaceId: ctx.workspace.id },
  });
  if (!domainRecord) {
    return NextResponse.json({ error: "Domain not found" }, { status: 404 });
  }

  const dkimTokens = (domainRecord.dkimTokens as unknown as DnsRecordSpec[]) || [];
  const check = body.forceVerifyDemo
    ? {
        spfVerified: true,
        dmarcVerified: true,
        dkimVerified: true,
        overallStatus: "VERIFIED" as const,
        details: { mode: "manual_override" },
      }
    : await checkDomainDnsVerification({
        domain: domainRecord.domain,
        provider: domainRecord.provider,
        spfRecord: domainRecord.spfRecord,
        dmarcRecord: domainRecord.dmarcRecord,
        dkimTokens,
      });

  const updated = await prisma.emailDomain.update({
    where: { id: domainRecord.id },
    data: {
      status: check.overallStatus,
      verifiedAt: check.overallStatus === "VERIFIED" ? new Date() : null,
      lastCheckedAt: new Date(),
    },
  });

  if (check.overallStatus === "VERIFIED") {
    await updateOnboardingStep(ctx.workspace.id, "domainVerified", true);
  }

  return NextResponse.json({
    domain: updated,
    verification: check,
  });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  await prisma.emailDomain.deleteMany({
    where: { id, workspaceId: ctx.workspace.id },
  });
  return NextResponse.json({ ok: true });
}

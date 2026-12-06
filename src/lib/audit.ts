import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

export async function recordAuditLog(params: {
  workspaceId: string;
  userId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        workspaceId: params.workspaceId,
        userId: params.userId ?? null,
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId ?? null,
        details: (params.details ?? {}) as Prisma.InputJsonValue,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}

export async function updateOnboardingStep(
  workspaceId: string,
  step: "whatsappConnected" | "domainVerified" | "contactsImported" | "firstCampaignSent",
  value = true
) {
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { onboardingSteps: true },
  });
  if (!ws) return;
  const current = (ws.onboardingSteps as Record<string, boolean>) || {};
  if (current[step] === value) return;
  await prisma.workspace.update({
    where: { id: workspaceId },
    data: {
      onboardingSteps: {
        ...current,
        [step]: value,
      },
    },
  });
}

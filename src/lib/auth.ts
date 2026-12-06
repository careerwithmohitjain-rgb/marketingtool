import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { WorkspaceRole } from "@prisma/client";

const SESSION_COOKIE_NAME = "mh_session";
const WORKSPACE_COOKIE_NAME = "mh_workspace";

function getJwtSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET || "dev-only-insecure-secret-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (typeof payload.userId !== "string" || typeof payload.email !== "string") {
      return null;
    }
    return {
      userId: payload.userId,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : "",
    };
  } catch {
    return null;
  }
}

export async function setSessionCookies(token: string, workspaceId?: string) {
  const cookieStore = await cookies();
  const isHttps = (process.env.NEXT_PUBLIC_APP_URL || "").startsWith("https://");
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  if (workspaceId) {
    cookieStore.set(WORKSPACE_COOKIE_NAME, workspaceId, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
}

export async function clearSessionCookies() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(WORKSPACE_COOKIE_NAME);
}

export interface AuthContext {
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
  workspace: {
    id: string;
    name: string;
    slug: string;
    brandName: string | null;
    websiteUrl: string | null;
    physicalAddress: string;
    creditBalance: number;
    isNewAccount: boolean;
    dailyWhatsAppLimit: number;
    dailyEmailLimit: number;
    whatsappSentToday: number;
    emailSentToday: number;
    onboardingSteps: Record<string, boolean>;
    acceptableUseAcceptedAt: Date | null;
  };
  role: WorkspaceRole;
  memberships: Array<{
    workspaceId: string;
    workspaceName: string;
    workspaceSlug: string;
    role: WorkspaceRole;
  }>;
}

export async function getAuthContext(preferredWorkspaceId?: string): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: {
      memberships: {
        include: {
          workspace: true,
        },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user || user.memberships.length === 0) return null;

  const workspaceCookie = preferredWorkspaceId || cookieStore.get(WORKSPACE_COOKIE_NAME)?.value;
  const activeMembership =
    user.memberships.find((m) => m.workspaceId === workspaceCookie) || user.memberships[0];

  const ws = activeMembership.workspace;
  const onboarding = (ws.onboardingSteps as Record<string, boolean>) || {
    whatsappConnected: false,
    domainVerified: false,
    contactsImported: false,
    firstCampaignSent: false,
  };

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    },
    workspace: {
      id: ws.id,
      name: ws.name,
      slug: ws.slug,
      brandName: ws.brandName,
      websiteUrl: ws.websiteUrl,
      physicalAddress: ws.physicalAddress,
      creditBalance: ws.creditBalance,
      isNewAccount: ws.isNewAccount,
      dailyWhatsAppLimit: ws.dailyWhatsAppLimit,
      dailyEmailLimit: ws.dailyEmailLimit,
      whatsappSentToday: ws.whatsappSentToday,
      emailSentToday: ws.emailSentToday,
      onboardingSteps: onboarding,
      acceptableUseAcceptedAt: ws.acceptableUseAcceptedAt,
    },
    role: activeMembership.role,
    memberships: user.memberships.map((m) => ({
      workspaceId: m.workspaceId,
      workspaceName: m.workspace.name,
      workspaceSlug: m.workspace.slug,
      role: m.role,
    })),
  };
}

export function hasRole(role: WorkspaceRole, allowed: WorkspaceRole[]): boolean {
  return allowed.includes(role);
}

export function canManageWorkspace(role: WorkspaceRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

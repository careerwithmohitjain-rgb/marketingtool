import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSessionToken, setSessionCookies } from "@/lib/auth";
import { APP_CONFIG } from "@/lib/config";
import { slugify } from "@/lib/utils";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const storedState = request.cookies.get("mh_oauth_state")?.value;

  if (!code || !state || !storedState || state !== storedState) {
    return NextResponse.redirect(`${APP_CONFIG.appUrl}/login?error=invalid_oauth_state`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${APP_CONFIG.appUrl}/api/auth/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${APP_CONFIG.appUrl}/login?error=google_oauth_not_configured`
    );
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${APP_CONFIG.appUrl}/login?error=google_token_failed`);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return NextResponse.redirect(`${APP_CONFIG.appUrl}/login?error=google_token_missing`);
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });

    if (!profileRes.ok) {
      return NextResponse.redirect(`${APP_CONFIG.appUrl}/login?error=google_profile_failed`);
    }

    const profile = (await profileRes.json()) as {
      id: string;
      email: string;
      name?: string;
      picture?: string;
    };

    const email = profile.email.toLowerCase();
    let user = await prisma.user.findFirst({
      where: {
        OR: [{ googleId: profile.id }, { email }],
      },
      include: { memberships: { orderBy: { joinedAt: "asc" } } },
    });

    let workspaceId: string;

    if (!user) {
      const wsName = `${profile.name || email.split("@")[0]}'s Workspace`;
      const slug = `${slugify(wsName) || "workspace"}-${Math.random().toString(36).slice(2, 7)}`;

      const created = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            email,
            name: profile.name || email.split("@")[0],
            googleId: profile.id,
            avatarUrl: profile.picture || null,
            emailVerifiedAt: new Date(),
          },
        });
        const newWs = await tx.workspace.create({
          data: {
            name: wsName,
            slug,
            brandName: wsName,
            creditBalance: 1000,
            isNewAccount: true,
            dailyWhatsAppLimit: APP_CONFIG.defaultDailyWhatsAppLimit,
            dailyEmailLimit: APP_CONFIG.defaultDailyEmailLimit,
            acceptableUseAcceptedAt: new Date(),
          },
        });
        await tx.workspaceMember.create({
          data: {
            workspaceId: newWs.id,
            userId: newUser.id,
            role: "OWNER",
          },
        });
        await tx.creditTransaction.create({
          data: {
            workspaceId: newWs.id,
            amount: 1000,
            balanceAfter: 1000,
            type: "BONUS",
            description: "Welcome starter credits",
          },
        });
        return { newUser, newWs };
      });

      user = {
        ...created.newUser,
        memberships: [],
      };
      workspaceId = created.newWs.id;
    } else {
      if (!user.googleId) {
        await prisma.user.update({
          where: { id: user.id },
          data: { googleId: profile.id, avatarUrl: profile.picture || user.avatarUrl },
        });
      }
      workspaceId = user.memberships[0]?.workspaceId;
    }

    const sessionToken = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
    });
    await setSessionCookies(sessionToken, workspaceId);

    const res = NextResponse.redirect(`${APP_CONFIG.appUrl}/dashboard`);
    res.cookies.delete("mh_oauth_state");
    return res;
  } catch (error) {
    console.error("Google OAuth callback error:", error);
    return NextResponse.redirect(`${APP_CONFIG.appUrl}/login?error=google_oauth_error`);
  }
}

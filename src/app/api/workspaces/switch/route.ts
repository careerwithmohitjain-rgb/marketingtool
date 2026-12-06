import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, createSessionToken, setSessionCookies } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json()) as { workspaceId?: string };
  if (!body.workspaceId) {
    return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
  }

  const member = ctx.memberships.find((m) => m.workspaceId === body.workspaceId);
  if (!member) {
    return NextResponse.json({ error: "Not a member of this workspace" }, { status: 403 });
  }

  const token = await createSessionToken({
    userId: ctx.user.id,
    email: ctx.user.email,
    name: ctx.user.name,
  });
  await setSessionCookies(token, member.workspaceId);

  return NextResponse.json({ ok: true, workspaceId: member.workspaceId });
}

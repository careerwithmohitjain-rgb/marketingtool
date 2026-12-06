import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { personalizeAndAppendComplianceFooter } from "@/lib/email-builder";
import { sendEmailViaProvider } from "@/lib/email-provider";
import { APP_CONFIG } from "@/lib/config";

const testEmailSchema = z.object({
  toEmail: z.string().email(),
  subject: z.string().min(1).max(200),
  fromName: z.string().min(1).max(100),
  fromEmail: z.string().email(),
  htmlContent: z.string().min(5),
});

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = testEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid test email details" }, { status: 400 });
  }

  const personalized = personalizeAndAppendComplianceFooter({
    html: parsed.data.htmlContent,
    subject: `[TEST] ${parsed.data.subject}`,
    contact: {
      firstName: ctx.user.name.split(" ")[0] || "Preview",
      lastName: ctx.user.name.split(" ").slice(1).join(" ") || "User",
      email: parsed.data.toEmail,
      city: "San Francisco",
      country: "US",
      customFields: {},
    },
    physicalAddress: ctx.workspace.physicalAddress,
    brandName: ctx.workspace.brandName || ctx.workspace.name,
    unsubscribeUrl: `${APP_CONFIG.appUrl}/api/email/unsubscribe?preview=true`,
  });

  try {
    const result = await sendEmailViaProvider({
      fromName: parsed.data.fromName,
      fromEmail: parsed.data.fromEmail,
      toEmail: parsed.data.toEmail,
      subject: personalized.subject,
      htmlBody: personalized.html,
      unsubscribeUrl: `${APP_CONFIG.appUrl}/api/email/unsubscribe?preview=true`,
    });

    return NextResponse.json({
      ok: true,
      provider: result.provider,
      providerMessageId: result.providerMessageId,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Test email failed" },
      { status: 400 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { normalizeEmail, normalizePhone } from "@/lib/utils";
import { recordAuditLog, updateOnboardingStep } from "@/lib/audit";

const submitSchema = z.object({
  firstName: z.string().max(100).optional().default(""),
  lastName: z.string().max(100).optional().default(""),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  channels: z.array(z.enum(["EMAIL", "WHATSAPP"])).min(1),
  consentAccepted: z.boolean().refine((v) => v === true, {
    message: "You must explicitly check the consent box to subscribe",
  }),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const form = await prisma.optInForm.findUnique({
    where: { slug },
    include: {
      workspace: {
        select: { name: true, brandName: true },
      },
    },
  });

  if (!form || !form.active) {
    return NextResponse.json({ error: "Form not found" }, { status: 404 });
  }

  return NextResponse.json({ form });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const form = await prisma.optInForm.findUnique({
    where: { slug },
  });

  if (!form || !form.active) {
    return NextResponse.json({ error: "Opt-in form not found" }, { status: 404 });
  }

  const body = await request.json();
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const email = parsed.data.email ? normalizeEmail(parsed.data.email) : null;
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;

  if (!email && !phone) {
    return NextResponse.json(
      { error: "Please provide a valid email address or phone number" },
      { status: 400 }
    );
  }

  const ipAddress =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const activeChannels = parsed.data.channels.filter((ch) =>
    ch === "EMAIL" ? Boolean(email) : Boolean(phone)
  );

  if (activeChannels.length === 0) {
    return NextResponse.json(
      { error: "Provide an email for Email updates or a phone number for WhatsApp updates" },
      { status: 400 }
    );
  }

  const contact = await prisma.$transaction(async (tx) => {
    const existing = await tx.contact.findFirst({
      where: {
        workspaceId: form.workspaceId,
        OR: [
          ...(email ? [{ email }] : []),
          ...(phone ? [{ phone }] : []),
        ],
      },
    });

    const targetContact = existing
      ? await tx.contact.update({
          where: { id: existing.id },
          data: {
            firstName: parsed.data.firstName.trim() || existing.firstName,
            lastName: parsed.data.lastName.trim() || existing.lastName,
            email: email || existing.email,
            phone: phone || existing.phone,
            city: parsed.data.city?.trim() || existing.city,
          },
        })
      : await tx.contact.create({
          data: {
            workspaceId: form.workspaceId,
            firstName: parsed.data.firstName.trim(),
            lastName: parsed.data.lastName.trim(),
            email,
            phone,
            city: parsed.data.city?.trim() || null,
            tags: [`form:${form.slug}`],
          },
        });

    for (const channel of activeChannels) {
      await tx.contactConsent.upsert({
        where: {
          contactId_channel: {
            contactId: targetContact.id,
            channel,
          },
        },
        update: {
          consented: true,
          revokedAt: null,
          source: `optin_form:${form.slug}`,
          consentedAt: new Date(),
          ipAddress,
          proofMetadata: { formId: form.id, consentText: form.consentText },
        },
        create: {
          workspaceId: form.workspaceId,
          contactId: targetContact.id,
          channel,
          consented: true,
          source: `optin_form:${form.slug}`,
          consentedAt: new Date(),
          ipAddress,
          proofMetadata: { formId: form.id, consentText: form.consentText },
        },
      });
    }

    await tx.optInForm.update({
      where: { id: form.id },
      data: { submissionsCount: { increment: 1 } },
    });

    return targetContact;
  });

  await updateOnboardingStep(form.workspaceId, "contactsImported", true);
  await recordAuditLog({
    workspaceId: form.workspaceId,
    action: "OPT_IN_FORM_SUBMITTED",
    resourceType: "Contact",
    resourceId: contact.id,
    ipAddress,
    details: { formSlug: form.slug, channels: activeChannels },
  });

  return NextResponse.json({
    ok: true,
    contactId: contact.id,
    redirectUrl: form.redirectUrl,
  });
}

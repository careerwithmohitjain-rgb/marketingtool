import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { compileBlocksToHtml } from "../src/lib/email-builder";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Marketing Hub database...");

  const passwordHash = await bcrypt.hash("DemoPass123!", 12);

  const owner = await prisma.user.upsert({
    where: { email: "owner@pulsereach.dev" },
    update: {},
    create: {
      name: "Aarav Patel",
      email: "owner@pulsereach.dev",
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@pulsereach.dev" },
    update: {},
    create: {
      name: "Maya Nair",
      email: "admin@pulsereach.dev",
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });

  const workspace = await prisma.workspace.upsert({
    where: { slug: "acme-growth" },
    update: {},
    create: {
      name: "Acme Growth Studio",
      slug: "acme-growth",
      brandName: "Acme Growth",
      websiteUrl: "https://acmegrowth.example.com",
      physicalAddress: "548 Market St, Suite 41200, San Francisco, CA 94104",
      creditBalance: 4850,
      isNewAccount: true,
      dailyWhatsAppLimit: 1000,
      dailyEmailLimit: 500,
      acceptableUseAcceptedAt: new Date(),
      onboardingSteps: {
        whatsappConnected: true,
        domainVerified: true,
        contactsImported: true,
        firstCampaignSent: true,
      },
    },
  });

  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: { workspaceId: workspace.id, userId: owner.id },
    },
    update: {},
    create: {
      workspaceId: workspace.id,
      userId: owner.id,
      role: "OWNER",
    },
  });

  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: { workspaceId: workspace.id, userId: admin.id },
    },
    update: {},
    create: {
      workspaceId: workspace.id,
      userId: admin.id,
      role: "ADMIN",
    },
  });

  // Seed Contacts with mandatory consent records
  const sampleContacts = [
    {
      firstName: "Riya",
      lastName: "Sharma",
      email: "riya.sharma@example.com",
      phone: "+919876543210",
      city: "Mumbai",
      country: "India",
      tags: ["vip", "early-bird"],
      customFields: { plan: "Pro", company: "FinFlow" },
      channels: ["EMAIL", "WHATSAPP"] as const,
      source: "website_signup_form",
    },
    {
      firstName: "Liam",
      lastName: "Chen",
      email: "liam.chen@example.com",
      phone: "+14155550101",
      city: "San Francisco",
      country: "USA",
      tags: ["vip", "saas"],
      customFields: { plan: "Enterprise", company: "CloudScale" },
      channels: ["EMAIL", "WHATSAPP"] as const,
      source: "checkout_optin",
    },
    {
      firstName: "Priya",
      lastName: "Verma",
      email: "priya.verma@example.com",
      phone: "+919822334455",
      city: "Bengaluru",
      country: "India",
      tags: ["newsletter"],
      customFields: { plan: "Starter", company: "ShopEase" },
      channels: ["EMAIL"] as const,
      source: "embed_widget",
    },
    {
      firstName: "Noah",
      lastName: "Williams",
      email: "noah.w@example.com",
      phone: "+14155550199",
      city: "Austin",
      country: "USA",
      tags: ["webinar", "vip"],
      customFields: { plan: "Pro", company: "RevOpsLab" },
      channels: ["WHATSAPP"] as const,
      source: "whatsapp_keyword_join",
    },
    {
      firstName: "Sofia",
      lastName: "Khan",
      email: "sofia.khan@example.com",
      phone: "+919811223344",
      city: "Delhi",
      country: "India",
      tags: ["early-bird"],
      customFields: { plan: "Pro", company: "ZenCart" },
      channels: ["EMAIL", "WHATSAPP"] as const,
      source: "csv_import_verified",
    },
  ];

  const createdContacts = [];
  for (const c of sampleContacts) {
    const existing = await prisma.contact.findFirst({
      where: { workspaceId: workspace.id, email: c.email },
    });
    if (existing) {
      createdContacts.push(existing);
      continue;
    }

    const contact = await prisma.contact.create({
      data: {
        workspaceId: workspace.id,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        phone: c.phone,
        city: c.city,
        country: c.country,
        tags: c.tags,
        customFields: c.customFields,
      },
    });

    for (const ch of c.channels) {
      await prisma.contactConsent.create({
        data: {
          workspaceId: workspace.id,
          contactId: contact.id,
          channel: ch,
          consented: true,
          source: c.source,
          consentedAt: new Date("2026-11-15T10:00:00Z"),
        },
      });
    }
    createdContacts.push(contact);
  }

  // Seed Suppression entry
  await prisma.suppressionEntry.upsert({
    where: {
      workspaceId_channel_value: {
        workspaceId: workspace.id,
        channel: "EMAIL",
        value: "bounced.lead@example.com",
      },
    },
    update: {},
    create: {
      workspaceId: workspace.id,
      channel: "EMAIL",
      value: "bounced.lead@example.com",
      reason: "BOUNCED",
      source: "ses_sns_webhook",
    },
  });

  // Seed Segment
  let vipSegment = await prisma.segment.findFirst({
    where: { workspaceId: workspace.id, name: "VIP Customers" },
  });
  if (!vipSegment) {
    vipSegment = await prisma.segment.create({
      data: {
        workspaceId: workspace.id,
        name: "VIP Customers",
        description: "High-LTV customers tagged VIP",
        channel: "ALL",
        filterRules: { tags: ["vip"] },
        contactCountCache: 3,
      },
    });
  }

  // Seed Opt-In Form
  await prisma.optInForm.upsert({
    where: { slug: "acme-vip-updates" },
    update: {},
    create: {
      workspaceId: workspace.id,
      name: "VIP Product & Offer Updates",
      slug: "acme-vip-updates",
      heading: "Get VIP Drops & Exclusive Guides",
      description: "Join 5,000+ marketers receiving weekly playbooks and flash deals.",
      channels: ["EMAIL", "WHATSAPP"],
      fields: ["firstName", "lastName", "email", "phone", "city"],
      consentText:
        "I explicitly opt in to receive marketing messages via the selected channels and agree to the Privacy Policy.",
      submissionsCount: 42,
    },
  });

  // Seed WhatsApp Config & Template & Campaign
  await prisma.whatsAppConfig.upsert({
    where: { workspaceId: workspace.id },
    update: {},
    create: {
      workspaceId: workspace.id,
      accessToken: "EAAG_DEMO_ACCESS_TOKEN_REPLACE_IN_SETTINGS",
      phoneNumberId: "102938475610293",
      wabaId: "998877665544332",
      displayPhoneNumber: "+1 415 555 0190",
      verifiedName: "Acme Growth",
      messagingTier: "TIER_1K",
      webhookVerified: true,
    },
  });

  const waTemplate = await prisma.whatsAppTemplate.upsert({
    where: {
      workspaceId_name_language: {
        workspaceId: workspace.id,
        name: "winter_vip_launch",
        language: "en_US",
      },
    },
    update: {},
    create: {
      workspaceId: workspace.id,
      metaTemplateId: "meta_tpl_99812",
      name: "winter_vip_launch",
      category: "MARKETING",
      language: "en_US",
      status: "APPROVED",
      headerType: "TEXT",
      headerContent: "VIP Early Access",
      bodyText:
        "Hi {{1}}, our Winter Sale is now live in {{2}}! Use code VIP25 for 25% off.",
      footerText: "Reply STOP to opt out",
      buttons: [
        { type: "URL", text: "Claim Offer", url: "https://acmegrowth.example.com/vip" },
        { type: "QUICK_REPLY", text: "Talk to Sales" },
      ],
      lastSyncedAt: new Date(),
    },
  });

  let waCamp = await prisma.whatsAppCampaign.findFirst({
    where: { workspaceId: workspace.id, name: "December VIP WhatsApp Drop" },
  });
  if (!waCamp) {
    waCamp = await prisma.whatsAppCampaign.create({
      data: {
        workspaceId: workspace.id,
        name: "December VIP WhatsApp Drop",
        templateId: waTemplate.id,
        segmentId: vipSegment.id,
        variableMapping: { "1": "firstName", "2": "city" },
        status: "COMPLETED",
        startedAt: new Date(Date.now() - 86400000),
        completedAt: new Date(Date.now() - 85000000),
        totalRecipients: 120,
        sentCount: 120,
        deliveredCount: 116,
        readCount: 94,
        failedCount: 4,
        repliedCount: 18,
        clickedCount: 34,
        leadsCount: 28,
        optedOutCount: 2,
        createdById: owner.id,
      },
    });

    await prisma.whatsAppInboxMessage.createMany({
      data: [
        {
          workspaceId: workspace.id,
          contactId: createdContacts[0]?.id ?? null,
          phone: "+919876543210",
          direction: "OUTBOUND",
          body: "Hi Riya, our Winter Sale is now live in Mumbai! Use code VIP25 for 25% off.",
          readByTeam: true,
          campaignId: waCamp.id,
          createdAt: new Date(Date.now() - 7200000),
        },
        {
          workspaceId: workspace.id,
          contactId: createdContacts[0]?.id ?? null,
          phone: "+919876543210",
          direction: "INBOUND",
          body: "Awesome! Does VIP25 work on the annual Pro plan?",
          readByTeam: false,
          campaignId: waCamp.id,
          createdAt: new Date(Date.now() - 3600000),
        },
      ],
    });
  } else if (waCamp.clickedCount === 0) {
    waCamp = await prisma.whatsAppCampaign.update({
      where: { id: waCamp.id },
      data: { clickedCount: 34, leadsCount: 28 },
    });
  }

  const existingLeadCount = await prisma.whatsAppLead.count({
    where: { workspaceId: workspace.id },
  });
  if (existingLeadCount === 0) {
    await prisma.whatsAppLead.createMany({
      data: [
        {
          workspaceId: workspace.id,
          campaignId: waCamp.id,
          contactId: createdContacts[0]?.id ?? null,
          phone: "+919876543210",
          name: "Riya Sharma",
          status: "QUALIFIED",
          interactionType: "REPLY",
          lastMessage: "Awesome! Does VIP25 work on the annual Pro plan?",
          score: 85,
          notes: "Interested in annual Pro upgrade",
        },
        {
          workspaceId: workspace.id,
          campaignId: waCamp.id,
          contactId: createdContacts[1]?.id ?? null,
          phone: "+14155550101",
          name: "Liam Chen",
          status: "CONVERTED",
          interactionType: "BUTTON_CLICK",
          buttonClicked: "Claim Offer",
          lastMessage: "Clicked button: Claim Offer",
          score: 95,
          notes: "Redeemed VIP25 checkout link",
        },
        {
          workspaceId: workspace.id,
          campaignId: waCamp.id,
          contactId: createdContacts[4]?.id ?? null,
          phone: "+919811223344",
          name: "Sofia Khan",
          status: "INTERESTED",
          interactionType: "BUTTON_CLICK",
          buttonClicked: "Talk to Sales",
          lastMessage: "Clicked button: Talk to Sales",
          score: 65,
        },
      ],
    });
  }

  // Seed Email Domain, Template, Campaign
  await prisma.emailDomain.upsert({
    where: {
      workspaceId_domain: {
        workspaceId: workspace.id,
        domain: "mail.acmegrowth.example.com",
      },
    },
    update: {},
    create: {
      workspaceId: workspace.id,
      domain: "mail.acmegrowth.example.com",
      provider: "SES",
      status: "VERIFIED",
      spfRecord: "v=spf1 include:amazonses.com ~all",
      dmarcRecord:
        "v=DMARC1; p=quarantine; rua=mailto:dmarc@mail.acmegrowth.example.com; pct=100",
      dkimTokens: [
        {
          type: "CNAME",
          name: "abc123._domainkey.mail.acmegrowth.example.com",
          value: "abc123.dkim.amazonses.com",
          purpose: "DKIM",
        },
      ],
      verifiedAt: new Date(),
    },
  });

  const sampleBlocks = [
    {
      id: "b1",
      type: "heading" as const,
      text: "Hey {{first_name}}, Q4 Growth Playbook is here",
      align: "left" as const,
    },
    {
      id: "b2",
      type: "text" as const,
      text: "We analyzed 1,200+ WhatsApp & Email campaigns to uncover what drives 3x higher conversions in {{city}}.",
      align: "left" as const,
    },
    {
      id: "b3",
      type: "button" as const,
      label: "Read the Full Playbook",
      url: "https://acmegrowth.example.com/playbook",
      bgColor: "#2563eb",
      textColor: "#ffffff",
      align: "center" as const,
    },
  ];
  const sampleHtml = compileBlocksToHtml(sampleBlocks, "Benchmark insights inside");

  let emailTpl = await prisma.emailTemplate.findFirst({
    where: { workspaceId: workspace.id, name: "Monthly Newsletter" },
  });
  if (!emailTpl) {
    emailTpl = await prisma.emailTemplate.create({
      data: {
        workspaceId: workspace.id,
        name: "Monthly Newsletter",
        subject: "Hey {{first_name}}, Q4 Growth Playbook",
        previewText: "Benchmark insights inside",
        blocks: sampleBlocks,
        htmlContent: sampleHtml,
      },
    });
  }

  const existingEmailCamp = await prisma.emailCampaign.findFirst({
    where: { workspaceId: workspace.id, name: "Q4 Playbook Newsletter (A/B)" },
  });
  if (!existingEmailCamp) {
    await prisma.emailCampaign.create({
      data: {
        workspaceId: workspace.id,
        name: "Q4 Playbook Newsletter (A/B)",
        subjectA: "Hey {{first_name}}, your Q4 Growth Playbook",
        subjectB: "3x your retention in {{city}} with these tactics",
        abTestEnabled: true,
        abTestSplitPercent: 50,
        previewText: "Benchmark insights inside",
        fromName: "Aarav from Acme",
        fromEmail: "aarav@mail.acmegrowth.example.com",
        templateId: emailTpl.id,
        htmlContent: sampleHtml,
        segmentId: vipSegment.id,
        status: "COMPLETED",
        startedAt: new Date(Date.now() - 43200000),
        completedAt: new Date(Date.now() - 42000000),
        totalRecipients: 450,
        sentCount: 450,
        deliveredCount: 441,
        openCount: 312,
        uniqueOpenCount: 224,
        clickCount: 118,
        uniqueClickCount: 89,
        bounceCount: 6,
        complaintCount: 1,
        unsubscribeCount: 4,
        failedCount: 3,
        createdById: owner.id,
      },
    });
  }

  // Seed Credit Transaction & Audit Log
  const txCount = await prisma.creditTransaction.count({
    where: { workspaceId: workspace.id },
  });
  if (txCount === 0) {
    await prisma.creditTransaction.createMany({
      data: [
        {
          workspaceId: workspace.id,
          amount: 5000,
          balanceAfter: 5000,
          type: "TOPUP",
          description: "Starter + Welcome credits",
        },
        {
          workspaceId: workspace.id,
          amount: -150,
          balanceAfter: 4850,
          type: "EMAIL_SEND",
          description: "Q4 Playbook Newsletter (A/B)",
        },
      ],
    });
  }

  const auditCount = await prisma.auditLog.count({
    where: { workspaceId: workspace.id },
  });
  if (auditCount === 0) {
    await prisma.auditLog.create({
      data: {
        workspaceId: workspace.id,
        userId: owner.id,
        action: "CAMPAIGN_EMAIL_SENT",
        resourceType: "EmailCampaign",
        details: { name: "Q4 Playbook Newsletter (A/B)", totalRecipients: 450 },
      },
    });
  }

  console.log("Seed complete! Demo login: owner@pulsereach.dev / DemoPass123!");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

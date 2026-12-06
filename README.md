# PulseReach Marketing Hub (`[YOUR BRAND NAME] Marketing Hub`)

A production-ready, multi-user SaaS marketing platform featuring **Bulk WhatsApp Campaigns (Official Meta Cloud API)** and **Bulk Email Campaigns (Amazon SES / Resend / Brevo / SendGrid)** with built-in consent management, global suppression lists, BullMQ job queues, and Razorpay credit billing.

> **White-Label Branding**: Set `NEXT_PUBLIC_APP_NAME` and `NEXT_PUBLIC_BRAND_NAME` in `.env` to customize `[YOUR BRAND NAME] Marketing Hub` across the UI, emails, and metadata.

---

## Tech Stack

- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui primitives (Radix UI), Light/Dark mode
- **Backend API**: Next.js Route Handlers (Node.js runtime) + Zod validation
- **Database**: PostgreSQL + Prisma ORM
- **Background Queues**: Redis + BullMQ (`src/workers/`)
- **Auth**: Email/password (`bcryptjs` + HMAC-signed `jose` JWT cookies) + Google OAuth 2.0 + Multi-Workspace RBAC (`OWNER`, `ADMIN`, `MEMBER`)
- **Billing**: Credit-based wallet with Razorpay integration (live order/signature/webhook + placeholder mode)

---

## Folder Structure

```text
├── prisma/
│   ├── schema.prisma          # PostgreSQL schema (Users, Workspaces, Contacts, WhatsApp, Email, Billing, Audit)
│   └── seed.ts                # Demo workspace, contacts, approved templates, campaigns & ledger
├── src/
│   ├── app/
│   │   ├── (app)/             # Authenticated workspace pages (Sidebar + Dark/Light Shell)
│   │   │   ├── dashboard/     # Stats, funnel chart, daily limits & onboarding checklist
│   │   │   ├── contacts/      # Contacts CRUD, CSV/XLSX import wizard, Segments, Suppression list
│   │   │   ├── whatsapp/      # Campaign builder, Template manager, Inbox, Cloud API settings
│   │   │   ├── email/         # Campaign builder (A/B + test send), Block/HTML editor, Domain DNS wizard
│   │   │   ├── compliance/    # Opt-in form builder, embeddable widget, audit log
│   │   │   ├── billing/       # Razorpay credit top-ups & transaction ledger
│   │   │   └── settings/      # Workspace profile, physical footer address & team roles
│   │   ├── api/               # REST API routes & webhooks
│   │   ├── forms/[slug]/      # Public hosted opt-in capture page (embeddable via iframe)
│   │   ├── login/ & signup/   # Email/password + Google login
│   │   ├── terms/ & privacy/  # Legal & Acceptable Use Policy
│   │   └── page.tsx           # Public SaaS landing page with pricing & CTA
│   ├── components/            # AppShell & shadcn/ui components
│   ├── lib/                   # Prisma, Redis, Auth, Compliance, CSV/XLSX parser, WhatsApp & Email engines
│   └── workers/               # Standalone BullMQ worker process (`npm run worker`)
├── .env.example
└── package.json
```

---

## Local Setup

### 1. Prerequisites
- Node.js 20+
- PostgreSQL 15+
- Redis 7+

### 2. Install & Configure
```bash
cp .env.example .env
npm install
```
Update `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`, and `EMAIL_TRACKING_SECRET` in `.env`.

### 3. Push Schema & Seed Demo Data
```bash
npx prisma generate
npx prisma db push
npm run db:seed
```
Demo credentials created by the seed script:
- **Email**: `owner@pulsereach.dev`
- **Password**: `DemoPass123!`

### 4. Run Web App & Background Workers
In terminal 1:
```bash
npm run dev
```
In terminal 2 (BullMQ WhatsApp & Email dispatch workers):
```bash
npm run worker
```

### 5. Run Automated Tests & Checks
```bash
npm test
npm run typecheck
npm run build
```

---

## API Key Setup Guides

### Module 1: Meta WhatsApp Business Cloud API
1. Create a Business App in [Meta for Developers](https://developers.facebook.com/) and add the **WhatsApp** product.
2. Create a **System User** in Meta Business Suite with `whatsapp_business_messaging` and `whatsapp_business_management` permissions, and generate a permanent Access Token.
3. Copy your **Phone Number ID** and **WhatsApp Business Account (WABA) ID** from WhatsApp → API Setup.
4. In the app, go to **WhatsApp Campaigns → Cloud API Settings** and save your credentials.
5. Configure the Meta Webhook:
   - **Callback URL**: `https://your-domain.com/api/webhooks/whatsapp`
   - **Verify Token**: matches `META_WEBHOOK_VERIFY_TOKEN` in `.env`
   - **Subscribed Field**: `messages`
   - Set `META_APP_SECRET` in `.env` to verify `X-Hub-Signature-256` payloads in production.

### Module 2: Amazon SES (or Resend / Brevo / SendGrid)
Set `EMAIL_PROVIDER` in `.env` (`ses`, `resend`, `brevo`, `sendgrid`, or `mock` for local testing).

For **Amazon SES**:
1. Create an IAM user with `ses:SendEmail`, `ses:SendRawEmail`, `ses:CreateEmailIdentity`, and `ses:GetEmailIdentity`.
2. Set `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` in `.env`.
3. In **Email Campaigns → Sending Domains**, add your domain (e.g., `mail.yourdomain.com`) to generate SPF, DKIM (`CNAME`), and DMARC DNS records. Add them to your DNS provider and click **Check DNS**.
4. For bounce & spam complaint auto-suppression:
   - Configure an Amazon SNS topic for SES **Bounces**, **Complaints**, and **Deliveries**.
   - Add an HTTPS subscription pointing to `https://your-domain.com/api/webhooks/email`.

### Google OAuth Login (Optional)
1. Create OAuth 2.0 Web Credentials in Google Cloud Console.
2. Set authorized redirect URI to `https://your-domain.com/api/auth/google/callback`.
3. Populate `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`.

### Razorpay Billing (Optional / Placeholder Ready)
- Leave `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` empty to test credit purchases in Placeholder Mode.
- For live payments, set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`, and point Razorpay webhooks (`payment.captured`) to `https://your-domain.com/api/webhooks/razorpay`.

---

## Deployment (Vercel + Railway/Render)

1. **PostgreSQL & Redis (Railway / Render / Neon / Upstash)**:
   - Provision managed PostgreSQL and Redis instances.
   - Run `npx prisma db push` (or `prisma migrate deploy`) against your production `DATABASE_URL`.
2. **Frontend & API Routes (Vercel)**:
   - Import this repository into Vercel.
   - Add all environment variables from `.env.example` (including `NEXT_PUBLIC_APP_URL=https://your-app.vercel.app`).
   - Build command: `prisma generate && next build`.
3. **Background Queue Workers (Railway / Render)**:
   - Deploy a second service from the same repository as a **Background Worker**.
   - Set the same `DATABASE_URL`, `REDIS_URL`, Meta, and SES env vars.
   - Start command: `npm run worker`.

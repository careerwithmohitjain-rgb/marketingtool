import Link from "next/link";
import {
  CheckCircle2,
  Mail,
  MessageSquare,
  ShieldCheck,
  Zap,
  ArrowRight,
  BarChart3,
  Users,
} from "lucide-react";
import { APP_CONFIG, CREDIT_PACKS } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-lg">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Zap className="h-4 w-4" />
            </div>
            <span>{APP_CONFIG.appName}</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            <a href="#features" className="hover:text-foreground">
              Features
            </a>
            <a href="#compliance" className="hover:text-foreground">
              Compliance
            </a>
            <a href="#pricing" className="hover:text-foreground">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Button variant="ghost" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/signup">
                Start Free
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-16 md:py-24 px-4 sm:px-6 border-b bg-gradient-to-b from-primary/5 via-background to-background">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          <Badge variant="secondary" className="px-3 py-1 text-xs">
            Official Meta WhatsApp Cloud API + Amazon SES
          </Badge>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight">
            Multi-Channel Marketing That Respects Consent & Scales Effortlessly
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground max-w-3xl mx-auto">
            {APP_CONFIG.appName} unifies Bulk WhatsApp Campaigns and Bulk Email Campaigns
            in one multi-tenant workspace—with built-in consent verification, automated
            suppression lists, queue-backed delivery, and real-time analytics.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Button size="lg" asChild>
              <Link href="/signup">
                Create Free Workspace (1,000 Credits)
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/login">Open Demo Workspace</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Modules & Features */}
      <section id="features" className="py-16 md:py-20 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        <div className="text-center mb-12 space-y-2">
          <h2 className="text-3xl font-bold">Two Production Modules, One Unified Hub</h2>
          <p className="text-muted-foreground">
            Everything your growth team needs from contact capture to campaign attribution.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <MessageSquare className="h-8 w-8 text-emerald-500 mb-2" />
              <CardTitle>Official WhatsApp Cloud API</CardTitle>
              <CardDescription>
                Connect your WABA & Phone Number ID directly via Meta Graph API. No
                unofficial QR hacks.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>• Template manager with Meta approval sync</p>
              <p>• Variables, header media & quick-reply buttons</p>
              <p>• Shared team inbox + auto STOP opt-out handling</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Mail className="h-8 w-8 text-blue-500 mb-2" />
              <CardTitle>High-Deliverability Bulk Email</CardTitle>
              <CardDescription>
                Powered by Amazon SES (or Resend/Brevo/SendGrid) with guided DNS setup.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>• SPF, DKIM & DMARC verification wizard</p>
              <p>• Drag-and-drop block editor + HTML import</p>
              <p>• A/B subject testing, opens, clicks & one-click unsubscribe</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Users className="h-8 w-8 text-violet-500 mb-2" />
              <CardTitle>Smart Contacts & Workspaces</CardTitle>
              <CardDescription>
                Team-ready workspaces with Owner, Admin, and Member permissions.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>• CSV & Excel import with column mapping</p>
              <p>• Automatic duplicate & invalid contact detection</p>
              <p>• Dynamic segments by tags, city & custom fields</p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Compliance Section */}
      <section id="compliance" className="py-16 px-4 sm:px-6 bg-muted/40 border-y">
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-10 items-center">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-primary font-semibold text-sm">
              <ShieldCheck className="h-5 w-5" />
              <span>Compliance & Reputation Protection</span>
            </div>
            <h2 className="text-3xl font-bold">Built-in Guardrails on Every Send</h2>
            <p className="text-muted-foreground">
              Protect your sender reputation and stay compliant with Meta policies,
              CAN-SPAM, and GDPR out of the box.
            </p>
            <ul className="space-y-2.5 text-sm">
              {[
                "Blocks any campaign send to contacts without channel-specific consent",
                "Global opt-out suppression list enforced across workers & webhooks",
                "Mandatory unsubscribe link, physical address & List-Unsubscribe header",
                "Public opt-in form builder + embeddable website widget",
                "Complete audit log of every campaign and daily new-account limits",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-3">
              <BarChart3 className="h-6 w-6 text-primary" />
              <div>
                <h3 className="font-semibold">BullMQ + Redis Rate-Limited Queues</h3>
                <p className="text-xs text-muted-foreground">
                  Respects Meta messaging tiers & retries transient errors automatically
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border p-3 bg-background">
                <p className="text-xs text-muted-foreground">WhatsApp Cost</p>
                <p className="text-lg font-bold">{APP_CONFIG.whatsappCreditCost} credits / msg</p>
              </div>
              <div className="rounded-lg border p-3 bg-background">
                <p className="text-xs text-muted-foreground">Email Cost</p>
                <p className="text-lg font-bold">{APP_CONFIG.emailCreditCost} credit / msg</p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-16 md:py-20 px-4 sm:px-6 max-w-6xl mx-auto w-full">
        <div className="text-center mb-12 space-y-2">
          <h2 className="text-3xl font-bold">Simple Pay-As-You-Grow Credit Packs</h2>
          <p className="text-muted-foreground">
            Start with 1,000 free credits. Top up anytime via Razorpay with zero monthly lock-in.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {CREDIT_PACKS.map((pack) => (
            <Card
              key={pack.id}
              className={
                "popular" in pack && pack.popular
                  ? "border-primary shadow-md relative"
                  : undefined
              }
            >
              <CardHeader>
                {"popular" in pack && pack.popular && (
                  <Badge className="w-fit mb-2">Most Popular</Badge>
                )}
                <CardTitle>{pack.name}</CardTitle>
                <CardDescription>{pack.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <span className="text-3xl font-bold">₹{pack.priceInr.toLocaleString()}</span>
                  <span className="text-sm text-muted-foreground ml-2">
                    (${pack.priceUsd} USD)
                  </span>
                </div>
                <p className="text-sm font-medium text-primary">
                  {pack.credits.toLocaleString()} Message Credits
                </p>
                <ul className="text-xs text-muted-foreground space-y-1.5">
                  <li>• Up to {pack.credits.toLocaleString()} emails or {Math.floor(pack.credits / 2).toLocaleString()} WhatsApp messages</li>
                  <li>• Unlimited team members & workspaces</li>
                  <li>• Credits never expire</li>
                </ul>
                <Button className="w-full" asChild>
                  <Link href="/signup">Get Started</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t py-8 px-4 sm:px-6 text-sm text-muted-foreground">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} {APP_CONFIG.appName}. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link href="/terms" className="hover:text-foreground">
              Terms of Use & Acceptable Use
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

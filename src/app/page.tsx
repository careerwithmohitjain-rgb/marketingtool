import Link from "next/link";
import {
  CheckCircle2,
  MessageSquare,
  ShieldCheck,
  Zap,
  ArrowRight,
  Users,
  TrendingUp,
  Image as ImageIcon,
} from "lucide-react";
import { APP_CONFIG } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b bg-white/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-lg">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Zap className="h-4 w-4" />
            </div>
            <span>{APP_CONFIG.appName}</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <a href="#compliance" className="hover:text-slate-900">
              Compliance
            </a>
            <a href="#free-plan" className="hover:text-slate-900">
              100% Free
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Button variant="ghost" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" asChild>
              <Link href="/signup">
                Start Free
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-16 md:py-24 px-4 sm:px-6 border-b bg-gradient-to-b from-emerald-50/70 via-white to-white">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          <Badge variant="success" className="px-3 py-1 text-xs">
            100% Free Forever · Official WhatsApp Business Cloud API
          </Badge>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-slate-900">
            Bulk WhatsApp Campaigns &amp; Lead Generation — Completely Free
          </h1>
          <p className="text-lg md:text-xl text-slate-600 max-w-3xl mx-auto">
            Paste phone numbers or upload Excel files, design rich campaigns with Photos,
            PDFs, Videos &amp; custom buttons, shoot at high speed, and track every customer
            reply and lead in one fast workspace.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Button
              size="lg"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              asChild
            >
              <Link href="/signup">
                Create Free Account (Unlimited)
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/login">Open Demo Workspace</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-16 md:py-20 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        <div className="text-center mb-12 space-y-2">
          <h2 className="text-3xl font-bold">Everything You Need for WhatsApp Growth</h2>
          <p className="text-slate-600">
            Built for speed, rich media campaigns, and real-time lead capture.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card className="bg-white">
            <CardHeader>
              <Users className="h-8 w-8 text-emerald-600 mb-2" />
              <CardTitle className="text-base">Paste or Upload Excel</CardTitle>
              <CardDescription>
                Paste numbers directly or drop an Excel/CSV file with instant duplicate &amp;
                invalid filtering.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-white">
            <CardHeader>
              <ImageIcon className="h-8 w-8 text-sky-600 mb-2" />
              <CardTitle className="text-base">Photo, Video, PDF &amp; Buttons</CardTitle>
              <CardDescription>
                Attach media headers, personalize with templates, and add up to 3 custom
                buttons like &quot;Click Here&quot;.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-white">
            <CardHeader>
              <TrendingUp className="h-8 w-8 text-violet-600 mb-2" />
              <CardTitle className="text-base">Lead Generation CRM</CardTitle>
              <CardDescription>
                Track delivered, read, button clicks, and replies. Score &amp; qualify leads
                from New to Converted.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-white">
            <CardHeader>
              <MessageSquare className="h-8 w-8 text-emerald-600 mb-2" />
              <CardTitle className="text-base">Official Meta Cloud API</CardTitle>
              <CardDescription>
                No QR-session hacks or bans. Queue-backed sending with live inbox and auto
                STOP opt-out handling.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>

      {/* Compliance + Free Forever Section */}
      <section id="compliance" className="py-16 px-4 sm:px-6 bg-slate-50 border-y">
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-10 items-center">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-emerald-700 font-semibold text-sm">
              <ShieldCheck className="h-5 w-5" />
              <span>Built-In Consent &amp; Opt-Out Safety</span>
            </div>
            <h2 className="text-3xl font-bold">Fast Sending, Zero Compromise</h2>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {[
                "Blocks sending to any contact on your global suppression list",
                "Automatic STOP keyword detection & instant opt-out",
                "Public opt-in form builder + embeddable website widget",
                "Multi-user workspaces with Owner, Admin & Member roles",
                "Full audit log of every campaign shot",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <Card id="free-plan" className="p-8 bg-white border-emerald-200 shadow-sm space-y-4">
            <Badge variant="success" className="w-fit">
              Free For Everyone
            </Badge>
            <h3 className="text-3xl font-extrabold">$0 / month</h3>
            <p className="text-sm text-slate-600">
              No credit packs, no paywalls, no monthly subscriptions. Connect your own
              WhatsApp Business Cloud API and shoot unlimited campaigns.
            </p>
            <Button
              size="lg"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
              asChild
            >
              <Link href="/signup">Get Started Free</Link>
            </Button>
          </Card>
        </div>
      </section>

      <footer className="mt-auto border-t py-8 px-4 sm:px-6 text-sm text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} {APP_CONFIG.appName}.</p>
          <div className="flex items-center gap-6">
            <Link href="/terms" className="hover:text-slate-900">
              Terms of Use &amp; Acceptable Use
            </Link>
            <Link href="/privacy" className="hover:text-slate-900">
              Privacy Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

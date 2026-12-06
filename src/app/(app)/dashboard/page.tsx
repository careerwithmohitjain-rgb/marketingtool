"use client";

import * as React from "react";
import Link from "next/link";
import {
  Send,
  CheckCheck,
  Eye,
  MousePointerClick,
  UserCheck,
  UserMinus,
  CheckCircle2,
  Circle,
  MessageSquare,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatNumber, formatPercent } from "@/lib/utils";

interface DashboardData {
  workspace: {
    name: string;
    dailyWhatsAppLimit: number;
    whatsappSentToday: number;
  };
  stats: {
    sent: number;
    delivered: number;
    read: number;
    clicked: number;
    replied: number;
    failed: number;
    optedOut: number;
  };
  totalContacts: number;
  suppressedCount: number;
  leadsCount: number;
  onboarding: {
    whatsappConnected: boolean;
    contactsImported: boolean;
    firstCampaignSent: boolean;
  };
  recentCampaigns: Array<{
    id: string;
    name: string;
    status: string;
    sent: number;
    delivered: number;
    read: number;
    clicked: number;
    leads: number;
    failed: number;
    optedOut: number;
    createdAt: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Loading WhatsApp analytics...</p>
      </div>
    );
  }

  const checklist = [
    {
      label: "Connect WhatsApp Business number (or use Sandbox)",
      done: data.onboarding.whatsappConnected,
      href: "/whatsapp",
    },
    {
      label: "Paste numbers, upload Excel, or import contacts",
      done: data.onboarding.contactsImported,
      href: "/whatsapp",
    },
    {
      label: "Shoot your first WhatsApp campaign",
      done: data.onboarding.firstCampaignSent,
      href: "/whatsapp",
    },
  ];
  const completedSteps = checklist.filter((c) => c.done).length;

  const statCards = [
    {
      title: "Messages Sent",
      value: data.stats.sent,
      icon: Send,
      sub: "100% Free Unlimited",
    },
    {
      title: "Delivered",
      value: data.stats.delivered,
      icon: CheckCheck,
      sub: `${formatPercent(data.stats.delivered, data.stats.sent)} delivery rate`,
    },
    {
      title: "Read",
      value: data.stats.read,
      icon: Eye,
      sub: `${formatPercent(data.stats.read, data.stats.delivered)} read rate`,
    },
    {
      title: "Button Clicks",
      value: data.stats.clicked,
      icon: MousePointerClick,
      sub: `${formatNumber(data.stats.replied)} customer replies`,
    },
    {
      title: "Leads Captured",
      value: data.leadsCount,
      icon: UserCheck,
      sub: `${formatNumber(data.suppressedCount)} opted out`,
    },
  ];

  const maxFunnel = Math.max(1, data.stats.sent, data.stats.delivered, data.stats.read);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              {data.workspace.name}
            </h1>
            <Badge variant="success">Free Plan</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {formatNumber(data.totalContacts)} contacts ·{" "}
            {formatNumber(data.leadsCount)} leads captured
          </p>
        </div>
        <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" asChild>
          <Link href="/whatsapp">
            <MessageSquare className="h-4 w-4" />
            Open WhatsApp Studio
          </Link>
        </Button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.title} className="bg-white">
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {s.title}
                </CardTitle>
                <Icon className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{formatNumber(s.value)}</div>
                <p className="text-xs text-muted-foreground mt-1">{s.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Onboarding + Funnel + Guardrails */}
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="bg-white">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Quick Start Checklist</CardTitle>
              <Badge variant={completedSteps === 3 ? "success" : "secondary"}>
                {completedSteps}/3 Done
              </Badge>
            </div>
            <CardDescription>Launch your WhatsApp campaigns in minutes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {checklist.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center justify-between rounded-lg border p-2.5 text-sm hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-muted-foreground shrink-0" />
                  )}
                  <span className={item.done ? "line-through text-muted-foreground" : ""}>
                    {item.label}
                  </span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="text-base">WhatsApp Interaction Funnel</CardTitle>
            <CardDescription>Sent → Delivered → Read → Clicked</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { label: "Sent", val: data.stats.sent, cls: "bg-emerald-300" },
              { label: "Delivered", val: data.stats.delivered, cls: "bg-emerald-500" },
              { label: "Read", val: data.stats.read, cls: "bg-emerald-600" },
              { label: "Button Clicks", val: data.stats.clicked, cls: "bg-sky-600" },
            ].map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{bar.label}</span>
                  <span className="font-semibold">{formatNumber(bar.val)}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full ${bar.cls}`}
                    style={{ width: `${Math.min(100, (bar.val / maxFunnel) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Reputation & Opt-Out Safety</CardTitle>
              <ShieldAlert className="h-4 w-4 text-emerald-600" />
            </div>
            <CardDescription>Daily WhatsApp warm-up protection</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>WhatsApp Sent Today</span>
                <span className="font-medium">
                  {data.workspace.whatsappSentToday} / {data.workspace.dailyWhatsAppLimit}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-500"
                  style={{
                    width: `${Math.min(
                      100,
                      (data.workspace.whatsappSentToday /
                        Math.max(1, data.workspace.dailyWhatsAppLimit)) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border p-3 text-xs text-slate-600 flex items-center gap-2">
              <UserMinus className="h-4 w-4 text-slate-400 shrink-0" />
              <span>
                Automatic <strong>STOP</strong> opt-out handling &amp; suppression list
                always active.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Campaigns */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-base">Recent WhatsApp Campaigns</CardTitle>
        </CardHeader>
        <CardContent>
          {data.recentCampaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No campaigns shot yet. Open WhatsApp Studio to shoot your first campaign!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4">Campaign</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Sent</th>
                    <th className="py-2 pr-4">Delivered</th>
                    <th className="py-2 pr-4">Read</th>
                    <th className="py-2 pr-4">Clicks</th>
                    <th className="py-2 pr-4">Leads</th>
                    <th className="py-2">Opted Out</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentCampaigns.map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-4 font-medium">{c.name}</td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={c.status === "COMPLETED" ? "success" : "secondary"}>
                          {c.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4">{formatNumber(c.sent)}</td>
                      <td className="py-2.5 pr-4">{formatNumber(c.delivered)}</td>
                      <td className="py-2.5 pr-4">{formatNumber(c.read)}</td>
                      <td className="py-2.5 pr-4">{formatNumber(c.clicked)}</td>
                      <td className="py-2.5 pr-4 font-semibold text-emerald-700">
                        {formatNumber(c.leads)}
                      </td>
                      <td className="py-2.5">{formatNumber(c.optedOut)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

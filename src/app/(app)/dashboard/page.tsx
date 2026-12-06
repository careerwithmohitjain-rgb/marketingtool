"use client";

import * as React from "react";
import Link from "next/link";
import {
  Send,
  CheckCheck,
  Eye,
  AlertTriangle,
  UserMinus,
  CheckCircle2,
  Circle,
  MessageSquare,
  Mail,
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
    creditBalance: number;
    isNewAccount: boolean;
    dailyWhatsAppLimit: number;
    dailyEmailLimit: number;
    whatsappSentToday: number;
    emailSentToday: number;
  };
  combined: {
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    optedOut: number;
  };
  whatsapp: { sent: number; delivered: number; read: number; failed: number; optedOut: number };
  email: { sent: number; delivered: number; read: number; failed: number; optedOut: number };
  totalContacts: number;
  suppressedCount: number;
  onboarding: {
    whatsappConnected: boolean;
    domainVerified: boolean;
    contactsImported: boolean;
    firstCampaignSent: boolean;
  };
  recentCampaigns: Array<{
    id: string;
    channel: "WHATSAPP" | "EMAIL";
    name: string;
    status: string;
    sent: number;
    delivered: number;
    engaged: number;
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
        <p className="text-sm text-muted-foreground">Loading campaign analytics...</p>
      </div>
    );
  }

  const checklist = [
    {
      label: "Connect WhatsApp Business number",
      done: data.onboarding.whatsappConnected,
      href: "/whatsapp",
    },
    {
      label: "Verify email sending domain (SPF/DKIM/DMARC)",
      done: data.onboarding.domainVerified,
      href: "/email",
    },
    {
      label: "Import or capture consented contacts",
      done: data.onboarding.contactsImported,
      href: "/contacts",
    },
    {
      label: "Launch your first campaign",
      done: data.onboarding.firstCampaignSent,
      href: "/whatsapp",
    },
  ];
  const completedSteps = checklist.filter((c) => c.done).length;

  const statCards = [
    {
      title: "Total Sent",
      value: data.combined.sent,
      icon: Send,
      sub: `WA: ${formatNumber(data.whatsapp.sent)} · Email: ${formatNumber(data.email.sent)}`,
    },
    {
      title: "Delivered",
      value: data.combined.delivered,
      icon: CheckCheck,
      sub: `${formatPercent(data.combined.delivered, data.combined.sent)} delivery rate`,
    },
    {
      title: "Read / Opened",
      value: data.combined.read,
      icon: Eye,
      sub: `${formatPercent(data.combined.read, data.combined.delivered)} engagement`,
    },
    {
      title: "Failed / Bounced",
      value: data.combined.failed,
      icon: AlertTriangle,
      sub: `${formatPercent(data.combined.failed, data.combined.sent)} failure rate`,
    },
    {
      title: "Opted Out",
      value: data.combined.optedOut,
      icon: UserMinus,
      sub: `${formatNumber(data.suppressedCount)} total suppressed`,
    },
  ];

  const maxChartVal = Math.max(
    1,
    data.whatsapp.sent,
    data.email.sent,
    data.whatsapp.delivered,
    data.email.delivered
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {data.workspace.name} Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            {formatNumber(data.totalContacts)} contacts &middot;{" "}
            {formatNumber(data.workspace.creditBalance)} credits available
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/whatsapp">
              <MessageSquare className="h-4 w-4 text-emerald-500" />
              New WhatsApp
            </Link>
          </Button>
          <Button asChild>
            <Link href="/email">
              <Mail className="h-4 w-4" />
              New Email
            </Link>
          </Button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.title}>
              <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {s.title}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{formatNumber(s.value)}</div>
                <p className="text-xs text-muted-foreground mt-1">{s.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Onboarding Checklist + Channel Chart + Daily Limits */}
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Onboarding Checklist</CardTitle>
              <Badge variant={completedSteps === 4 ? "success" : "secondary"}>
                {completedSteps}/4 Done
              </Badge>
            </div>
            <CardDescription>Complete setup to start sending</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {checklist.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center justify-between rounded-lg border p-2.5 text-sm hover:bg-accent transition-colors"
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

        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">Channel Funnel Comparison</CardTitle>
            <CardDescription>Sent vs Delivered vs Read/Opened</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              {
                label: "WhatsApp",
                sent: data.whatsapp.sent,
                delivered: data.whatsapp.delivered,
                read: data.whatsapp.read,
                color: "bg-emerald-500",
              },
              {
                label: "Email",
                sent: data.email.sent,
                delivered: data.email.delivered,
                read: data.email.read,
                color: "bg-blue-500",
              },
            ].map((ch) => (
              <div key={ch.label} className="space-y-2">
                <div className="flex justify-between text-xs font-medium">
                  <span>{ch.label}</span>
                  <span className="text-muted-foreground">
                    {formatNumber(ch.sent)} sent · {formatNumber(ch.read)} read
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full ${ch.color} opacity-40`}
                      style={{ width: `${Math.min(100, (ch.sent / maxChartVal) * 100)}%` }}
                    />
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full ${ch.color} opacity-75`}
                      style={{
                        width: `${Math.min(100, (ch.delivered / maxChartVal) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full ${ch.color}`}
                      style={{ width: `${Math.min(100, (ch.read / maxChartVal) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">
              Bars top-to-bottom: Sent, Delivered, Read/Opened.
            </p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Daily Reputation Guardrails</CardTitle>
              <ShieldAlert className="h-4 w-4 text-amber-500" />
            </div>
            <CardDescription>
              {data.workspace.isNewAccount
                ? "New-account warm-up limits active"
                : "Standard workspace limits"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>WhatsApp Sent Today</span>
                <span className="font-medium">
                  {data.workspace.whatsappSentToday} / {data.workspace.dailyWhatsAppLimit}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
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

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>Emails Sent Today</span>
                <span className="font-medium">
                  {data.workspace.emailSentToday} / {data.workspace.dailyEmailLimit}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-blue-500"
                  style={{
                    width: `${Math.min(
                      100,
                      (data.workspace.emailSentToday /
                        Math.max(1, data.workspace.dailyEmailLimit)) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
              Every send enforces recorded consent + global suppression list checks.
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Campaigns */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Campaigns</CardTitle>
        </CardHeader>
        <CardContent>
          {data.recentCampaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No campaigns launched yet. Start with WhatsApp or Email above!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4">Campaign</th>
                    <th className="py-2 pr-4">Channel</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Sent</th>
                    <th className="py-2 pr-4">Delivered</th>
                    <th className="py-2 pr-4">Read / Opens</th>
                    <th className="py-2 pr-4">Failed</th>
                    <th className="py-2">Opted Out</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentCampaigns.map((c) => (
                    <tr key={`${c.channel}-${c.id}`} className="border-b last:border-0">
                      <td className="py-2.5 pr-4 font-medium">{c.name}</td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="outline">{c.channel}</Badge>
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge
                          variant={
                            c.status === "COMPLETED"
                              ? "success"
                              : c.status === "FAILED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {c.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4">{formatNumber(c.sent)}</td>
                      <td className="py-2.5 pr-4">{formatNumber(c.delivered)}</td>
                      <td className="py-2.5 pr-4">{formatNumber(c.engaged)}</td>
                      <td className="py-2.5 pr-4">{formatNumber(c.failed)}</td>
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

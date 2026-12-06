"use client";

import * as React from "react";
import Link from "next/link";
import { ShieldCheck, Code, ExternalLink, Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface FormRow {
  id: string;
  name: string;
  slug: string;
  heading: string;
  channels: string[];
  submissionsCount: number;
}

interface AuditRow {
  id: string;
  action: string;
  resourceType: string;
  details: Record<string, unknown>;
  createdAt: string;
  user: { name: string; email: string } | null;
}

export default function CompliancePage() {
  const [forms, setForms] = React.useState<FormRow[]>([]);
  const [logs, setLogs] = React.useState<AuditRow[]>([]);
  const [name, setName] = React.useState("");
  const [heading, setHeading] = React.useState("Join Our Newsletter & VIP Alerts");
  const [description, setDescription] = React.useState(
    "Get product drops and exclusive offers."
  );
  const [consentText, setConsentText] = React.useState(
    "I agree to receive marketing messages via the selected channels and accept the Privacy Policy."
  );
  const [chEmail, setChEmail] = React.useState(false);
  const [chWa, setChWa] = React.useState(true);
  const [origin, setOrigin] = React.useState("http://localhost:3000");

  const loadData = React.useCallback(async () => {
    const [fRes, aRes] = await Promise.all([
      fetch("/api/opt-in-forms"),
      fetch("/api/audit-logs"),
    ]);
    if (fRes.ok) setForms((await fRes.json()).forms || []);
    if (aRes.ok) setLogs((await aRes.json()).logs || []);
  }, []);

  React.useEffect(() => {
    setOrigin(window.location.origin);
    loadData();
  }, [loadData]);

  async function handleCreateForm(e: React.FormEvent) {
    e.preventDefault();
    const channels: Array<"EMAIL" | "WHATSAPP"> = [];
    if (chEmail) channels.push("EMAIL");
    if (chWa) channels.push("WHATSAPP");

    const res = await fetch("/api/opt-in-forms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        heading,
        description,
        consentText,
        channels,
      }),
    });
    if (res.ok) {
      setName("");
      loadData();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Compliance, Opt-In Capture & Audit Logs
        </h1>
        <p className="text-sm text-muted-foreground">
          Build compliant signup forms, embed opt-in widgets on your website, and review
          every campaign send in the audit log.
        </p>
      </div>

      {/* Acceptable Use Banner */}
      <Card className="border-emerald-500/30 bg-emerald-500/5">
        <CardContent className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-6 w-6 text-emerald-500 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                Zero Purchased / Scraped Lists Policy Enforced
              </p>
              <p className="text-muted-foreground text-xs">
                Campaign dispatchers automatically block contacts without recorded consent
                or present on the suppression list.
              </p>
            </div>
          </div>
          <div className="flex gap-3 text-xs">
            <Link href="/terms" className="underline text-primary">
              Terms & Acceptable Use
            </Link>
            <Link href="/privacy" className="underline text-primary">
              Privacy Policy
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Form Builder + Embed Widgets */}
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">Opt-In Signup Form Builder</CardTitle>
            <CardDescription>Creates a hosted page + embeddable widget</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateForm} className="space-y-3">
              <div>
                <Label>Internal Form Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Homepage Footer Capture"
                  required
                />
              </div>
              <div>
                <Label>Public Heading</Label>
                <Input
                  value={heading}
                  onChange={(e) => setHeading(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Description</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div>
                <Label>Explicit Consent Checkbox Text</Label>
                <Textarea
                  value={consentText}
                  onChange={(e) => setConsentText(e.target.value)}
                  rows={3}
                  required
                />
              </div>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={chEmail}
                    onChange={(e) => setChEmail(e.target.checked)}
                  />
                  <span>Email</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={chWa}
                    onChange={(e) => setChWa(e.target.checked)}
                  />
                  <span>WhatsApp</span>
                </label>
              </div>
              <Button type="submit" className="w-full">
                <Plus className="h-4 w-4" />
                Create Opt-In Form
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Active Forms & Embeddable Widgets</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {forms.map((f) => {
              const publicUrl = `${origin}/forms/${f.slug}`;
              const scriptSnippet = `<script src="${origin}/api/opt-in-forms/widget/${f.slug}"></script>`;
              const embedCode = `<iframe src="${publicUrl}" width="100%" height="520" style="border:0;border-radius:12px;"></iframe>`;
              return (
                <div key={f.id} className="rounded-lg border p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm">{f.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Submissions: {f.submissionsCount} · Channels: {f.channels.join(", ")}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/forms/${f.slug}`} target="_blank">
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Form
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={async () => {
                          await fetch(`/api/opt-in-forms?id=${f.id}`, {
                            method: "DELETE",
                          });
                          loadData();
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="rounded bg-muted/40 p-2.5 text-xs space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                      <Code className="h-3.5 w-3.5" />
                      <span>Embeddable Website Widget Snippets</span>
                    </div>
                    <code className="block break-all font-mono">{scriptSnippet}</code>
                    <code className="block break-all font-mono text-muted-foreground">{embedCode}</code>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Compliance & Campaign Audit Log</CardTitle>
          <CardDescription>
            Immutable log of every campaign launched, import, and opt-out event
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4">Timestamp</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 pr-4">Resource</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 pr-4">
                      <Badge variant="outline" className="text-[11px]">
                        {log.action}
                      </Badge>
                    </td>
                    <td className="py-2 pr-4 text-xs">
                      {log.user?.email || "System / Webhook"}
                    </td>
                    <td className="py-2 pr-4 text-xs">{log.resourceType}</td>
                    <td className="py-2 text-xs font-mono text-muted-foreground">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

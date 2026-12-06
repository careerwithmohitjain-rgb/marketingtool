"use client";

import * as React from "react";
import {
  Send,
  Download,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Globe,
  FlaskConical,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { compileBlocksToHtml, EmailBlock } from "@/lib/email-builder";
import { formatPercent } from "@/lib/utils";

interface DomainRow {
  id: string;
  domain: string;
  provider: string;
  status: string;
  spfRecord: string;
  dmarcRecord: string;
  dkimTokens: Array<{ type: string; name: string; value: string; purpose: string }>;
}

interface EmailTemplateRow {
  id: string;
  name: string;
  subject: string;
  previewText: string | null;
  blocks: EmailBlock[];
  htmlContent: string;
}

interface EmailCampaignRow {
  id: string;
  name: string;
  subjectA: string;
  subjectB: string | null;
  abTestEnabled: boolean;
  status: string;
  totalRecipients: number;
  sentCount: number;
  deliveredCount: number;
  uniqueOpenCount: number;
  uniqueClickCount: number;
  bounceCount: number;
  complaintCount: number;
  unsubscribeCount: number;
}

const DEFAULT_BLOCKS: EmailBlock[] = [
  {
    id: "b1",
    type: "heading",
    text: "Hello {{first_name}}, big news!",
    align: "left",
  },
  {
    id: "b2",
    type: "text",
    text: "We just launched new features tailored for teams in {{city}}. Check them out below.",
    align: "left",
  },
  {
    id: "b3",
    type: "button",
    label: "Explore Now",
    url: "https://example.com",
    bgColor: "#2563eb",
    textColor: "#ffffff",
    align: "center",
  },
];

export default function EmailPage() {
  const [tab, setTab] = React.useState<"campaigns" | "editor" | "domains">(
    "campaigns"
  );
  const [domains, setDomains] = React.useState<DomainRow[]>([]);
  const [templates, setTemplates] = React.useState<EmailTemplateRow[]>([]);
  const [campaigns, setCampaigns] = React.useState<EmailCampaignRow[]>([]);
  const [segments, setSegments] = React.useState<
    Array<{ id: string; name: string; emailEligibleCount: number }>
  >([]);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  // Block Editor & Template state
  const [tplName, setTplName] = React.useState("New Campaign Template");
  const [blocks, setBlocks] = React.useState<EmailBlock[]>(DEFAULT_BLOCKS);
  const [editorMode, setEditorMode] = React.useState<"blocks" | "html">("blocks");
  const [rawHtml, setRawHtml] = React.useState(() =>
    compileBlocksToHtml(DEFAULT_BLOCKS)
  );

  // Campaign Builder state
  const [campName, setCampName] = React.useState("");
  const [subjectA, setSubjectA] = React.useState("Hey {{first_name}}, don't miss this");
  const [abTestEnabled, setAbTestEnabled] = React.useState(false);
  const [subjectB, setSubjectB] = React.useState("");
  const [abSplit, setAbSplit] = React.useState(50);
  const [previewText, setPreviewText] = React.useState("");
  const [fromName, setFromName] = React.useState("Acme Growth");
  const [fromEmail, setFromEmail] = React.useState("hello@mail.acmegrowth.example.com");
  const [segmentId, setSegmentId] = React.useState("");
  const [selectedTemplateId, setSelectedTemplateId] = React.useState("");
  const [sendNow, setSendNow] = React.useState(true);
  const [scheduledAt, setScheduledAt] = React.useState("");
  const [testEmailAddr, setTestEmailAddr] = React.useState("");

  // Domain Wizard state
  const [newDomain, setNewDomain] = React.useState("");
  const [domainProvider, setDomainProvider] = React.useState("SES");
  const [dragIdx, setDragIdx] = React.useState<number | null>(null);

  const activeHtml =
    editorMode === "blocks" ? compileBlocksToHtml(blocks, previewText) : rawHtml;

  const loadData = React.useCallback(async () => {
    const [dRes, tRes, cRes, sRes] = await Promise.all([
      fetch("/api/email/domains"),
      fetch("/api/email/templates"),
      fetch("/api/email/campaigns"),
      fetch("/api/segments"),
    ]);
    if (dRes.ok) setDomains((await dRes.json()).domains || []);
    if (tRes.ok) setTemplates((await tRes.json()).templates || []);
    if (cRes.ok) setCampaigns((await cRes.json()).campaigns || []);
    if (sRes.ok) setSegments((await sRes.json()).segments || []);
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  function addBlock(type: EmailBlock["type"]) {
    const id = Math.random().toString(36).slice(2, 9);
    const newBlock: EmailBlock =
      type === "heading"
        ? { id, type: "heading", text: "New Section Heading", align: "left" }
        : type === "text"
          ? { id, type: "text", text: "Write your message for {{first_name}}...", align: "left" }
          : type === "image"
            ? { id, type: "image", src: "https://placehold.co/600x240", alt: "Banner" }
            : type === "button"
              ? {
                  id,
                  type: "button",
                  label: "Click Here",
                  url: "https://example.com",
                  bgColor: "#2563eb",
                  textColor: "#ffffff",
                  align: "center",
                }
              : type === "divider"
                ? { id, type: "divider" }
                : { id, type: "spacer", height: 24 };
    setBlocks((prev) => [...prev, newBlock]);
  }

  function moveBlock(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function handleSaveTemplate() {
    setFeedback(null);
    const res = await fetch("/api/email/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tplName,
        subject: subjectA,
        previewText,
        blocks: editorMode === "blocks" ? blocks : [],
        htmlContent: activeHtml,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to save template" });
      return;
    }
    setFeedback({ type: "ok", msg: `Template "${data.template.name}" saved.` });
    setSelectedTemplateId(data.template.id);
    loadData();
  }

  async function handleSendTestEmail() {
    if (!testEmailAddr) {
      setFeedback({ type: "err", msg: "Enter a recipient email for the test send." });
      return;
    }
    setFeedback(null);
    const res = await fetch("/api/email/campaigns/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toEmail: testEmailAddr,
        subject: subjectA,
        fromName,
        fromEmail,
        htmlContent: activeHtml,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Test send failed" });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Test email sent via ${data.provider} (Message ID: ${data.providerMessageId}).`,
    });
  }

  async function handleLaunchCampaign(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/email/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: campName,
        subjectA,
        subjectB: abTestEnabled ? subjectB : null,
        abTestEnabled,
        abTestSplitPercent: abSplit,
        previewText: previewText || null,
        fromName,
        fromEmail,
        templateId: selectedTemplateId || null,
        htmlContent: activeHtml,
        segmentId: segmentId || null,
        sendNow,
        scheduledAt: sendNow ? null : scheduledAt,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to launch email campaign" });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Email campaign queued for ${data.eligibilitySummary.eligible} consented recipients.`,
    });
    setCampName("");
    loadData();
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/email/domains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain: newDomain, provider: domainProvider }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to add domain" });
      return;
    }
    setNewDomain("");
    setFeedback({ type: "ok", msg: `DNS records generated for ${data.domain.domain}.` });
    loadData();
  }

  async function handleVerifyDomain(id: string, forceVerifyDemo = false) {
    setFeedback(null);
    const res = await fetch("/api/email/domains", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, forceVerifyDemo }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Verification check failed" });
      return;
    }
    setFeedback({
      type: data.domain.status === "VERIFIED" ? "ok" : "err",
      msg:
        data.domain.status === "VERIFIED"
          ? `${data.domain.domain} is VERIFIED!`
          : `DNS check pending (SPF: ${data.verification.spfVerified}, DKIM: ${data.verification.dkimVerified}, DMARC: ${data.verification.dmarcVerified}).`,
    });
    loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bulk Email Campaigns</h1>
          <p className="text-sm text-muted-foreground">
            Amazon SES / multi-provider sending with A/B subject testing, block editor,
            one-click unsubscribe, and bounce suppression.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-destructive/10 border-destructive/30 text-destructive"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b pb-3">
        {[
          { id: "campaigns", label: "Campaign Builder & Reports" },
          { id: "editor", label: `Email Editor & Templates (${templates.length})` },
          { id: "domains", label: `Sending Domains (${domains.length})` },
        ].map((t) => (
          <Button
            key={t.id}
            variant={tab === t.id ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab(t.id as typeof tab)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {/* TAB 1: CAMPAIGN BUILDER & REPORTS */}
      {tab === "campaigns" && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Create & Launch Email Campaign</CardTitle>
                <CardDescription>
                  Personalize with {`{{first_name}}`}, {`{{city}}`}. Physical address &
                  List-Unsubscribe headers are injected automatically.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleLaunchCampaign} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label>Campaign Name</Label>
                      <Input
                        value={campName}
                        onChange={(e) => setCampName(e.target.value)}
                        placeholder="February Product Newsletter"
                        required
                      />
                    </div>
                    <div>
                      <Label>Load Template (optional)</Label>
                      <select
                        value={selectedTemplateId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedTemplateId(id);
                          const tpl = templates.find((t) => t.id === id);
                          if (tpl) {
                            if (tpl.subject) setSubjectA(tpl.subject);
                            if (tpl.previewText) setPreviewText(tpl.previewText);
                            if (tpl.blocks?.length) {
                              setBlocks(tpl.blocks);
                              setEditorMode("blocks");
                            } else {
                              setRawHtml(tpl.htmlContent);
                              setEditorMode("html");
                            }
                          }
                        }}
                        className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                      >
                        <option value="">Use Current Editor Design</option>
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label>From Name</Label>
                      <Input
                        value={fromName}
                        onChange={(e) => setFromName(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <Label>From Email</Label>
                      <Input
                        type="email"
                        value={fromEmail}
                        onChange={(e) => setFromEmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Subject Line {abTestEnabled ? "(Variant A)" : ""}</Label>
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={abTestEnabled}
                          onChange={(e) => setAbTestEnabled(e.target.checked)}
                        />
                        <FlaskConical className="h-3.5 w-3.5 text-primary" />
                        <span>Enable A/B Subject Test</span>
                      </label>
                    </div>
                    <Input
                      value={subjectA}
                      onChange={(e) => setSubjectA(e.target.value)}
                      required
                    />
                    {abTestEnabled && (
                      <div className="grid sm:grid-cols-3 gap-3 pt-1">
                        <div className="sm:col-span-2">
                          <Label className="text-xs">Subject Line (Variant B)</Label>
                          <Input
                            value={subjectB}
                            onChange={(e) => setSubjectB(e.target.value)}
                            placeholder="Alternative subject to test..."
                            required
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Variant A Split %</Label>
                          <Input
                            type="number"
                            min={10}
                            max={90}
                            value={abSplit}
                            onChange={(e) => setAbSplit(Number(e.target.value))}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label>Preview Text</Label>
                      <Input
                        value={previewText}
                        onChange={(e) => setPreviewText(e.target.value)}
                        placeholder="Short inbox snippet..."
                      />
                    </div>
                    <div>
                      <Label>Target Segment</Label>
                      <select
                        value={segmentId}
                        onChange={(e) => setSegmentId(e.target.value)}
                        className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                      >
                        <option value="">All Email-Consented Contacts</option>
                        {segments.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.emailEligibleCount} eligible)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        checked={sendNow}
                        onChange={() => setSendNow(true)}
                      />
                      <span>Send Now</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        checked={!sendNow}
                        onChange={() => setSendNow(false)}
                      />
                      <span>Schedule Later</span>
                    </label>
                    {!sendNow && (
                      <Input
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        className="w-auto"
                        required
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t">
                    <Button type="submit">
                      <Send className="h-4 w-4" />
                      {sendNow ? "Launch Email Campaign" : "Schedule Campaign"}
                    </Button>
                    <div className="flex items-center gap-2 ml-auto">
                      <Input
                        type="email"
                        value={testEmailAddr}
                        onChange={(e) => setTestEmailAddr(e.target.value)}
                        placeholder="test@yourdomain.com"
                        className="w-48"
                      />
                      <Button type="button" variant="outline" onClick={handleSendTestEmail}>
                        Send Test Email
                      </Button>
                    </div>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Email Preview Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Live Preview</CardTitle>
                  <CardDescription>Subject: {subjectA}</CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setTab("editor")}>
                  Edit Design
                </Button>
              </CardHeader>
              <CardContent>
                <iframe
                  title="Email Preview"
                  srcDoc={activeHtml}
                  className="w-full h-96 rounded-lg border bg-white"
                />
              </CardContent>
            </Card>
          </div>

          {/* Campaign Engagement Chart */}
          {campaigns.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Email Engagement & Deliverability Chart
                </CardTitle>
                <CardDescription>
                  Opens, clicks, bounces, and unsubscribes across recent campaigns
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {campaigns.slice(0, 5).map((c) => {
                  const base = Math.max(1, c.sentCount);
                  const openPct = Math.min(100, (c.uniqueOpenCount / base) * 100);
                  const clickPct = Math.min(100, (c.uniqueClickCount / base) * 100);
                  const bouncePct = Math.min(100, (c.bounceCount / base) * 100);
                  const unsubPct = Math.min(100, (c.unsubscribeCount / base) * 100);
                  return (
                    <div key={c.id} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{c.name}</span>
                        <span className="text-muted-foreground">
                          Opens {c.uniqueOpenCount} · Clicks {c.uniqueClickCount} · Bounces{" "}
                          {c.bounceCount} · Unsubs {c.unsubscribeCount}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <div className="h-2 rounded bg-muted overflow-hidden" title="Opens">
                          <div className="h-full bg-blue-500" style={{ width: `${openPct}%` }} />
                        </div>
                        <div className="h-2 rounded bg-muted overflow-hidden" title="Clicks">
                          <div className="h-full bg-emerald-500" style={{ width: `${clickPct}%` }} />
                        </div>
                        <div className="h-2 rounded bg-muted overflow-hidden" title="Bounces">
                          <div className="h-full bg-amber-500" style={{ width: `${bouncePct}%` }} />
                        </div>
                        <div className="h-2 rounded bg-muted overflow-hidden" title="Unsubscribes">
                          <div className="h-full bg-rose-500" style={{ width: `${unsubPct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-wrap gap-4 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-500" />Opens</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Clicks</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" />Bounces</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" />Unsubscribes</span>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Campaign Reports Table */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Email Campaign Analytics</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4">Campaign</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Sent</th>
                      <th className="py-2 pr-4">Opens</th>
                      <th className="py-2 pr-4">Clicks</th>
                      <th className="py-2 pr-4">Bounces</th>
                      <th className="py-2 pr-4">Unsubs / Spam</th>
                      <th className="py-2">Export</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="py-2.5 pr-4">
                          <div className="font-medium">{c.name}</div>
                          {c.abTestEnabled && (
                            <Badge variant="outline" className="text-[10px]">
                              A/B Test
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 pr-4">
                          <Badge variant={c.status === "COMPLETED" ? "success" : "secondary"}>
                            {c.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-4">{c.sentCount}</td>
                        <td className="py-2.5 pr-4">
                          {c.uniqueOpenCount} ({formatPercent(c.uniqueOpenCount, c.sentCount)})
                        </td>
                        <td className="py-2.5 pr-4">
                          {c.uniqueClickCount} ({formatPercent(c.uniqueClickCount, c.sentCount)})
                        </td>
                        <td className="py-2.5 pr-4">{c.bounceCount}</td>
                        <td className="py-2.5 pr-4">
                          {c.unsubscribeCount} / {c.complaintCount}
                        </td>
                        <td className="py-2.5">
                          <Button variant="outline" size="sm" asChild>
                            <a href={`/api/email/campaigns/${c.id}/export`}>
                              <Download className="h-3.5 w-3.5" />
                              CSV
                            </a>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: VISUAL BLOCK EDITOR & HTML IMPORT */}
      {tab === "editor" && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Email Designer</CardTitle>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant={editorMode === "blocks" ? "default" : "outline"}
                    onClick={() => setEditorMode("blocks")}
                  >
                    Block Editor
                  </Button>
                  <Button
                    size="sm"
                    variant={editorMode === "html" ? "default" : "outline"}
                    onClick={() => {
                      setRawHtml(compileBlocksToHtml(blocks, previewText));
                      setEditorMode("html");
                    }}
                  >
                    HTML Import
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Template name..."
                />
                <Button onClick={handleSaveTemplate}>Save Template</Button>
              </div>

              {editorMode === "blocks" ? (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {(["heading", "text", "button", "image", "divider"] as const).map(
                      (type) => (
                        <Button
                          key={type}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => addBlock(type)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {type}
                        </Button>
                      )
                    )}
                  </div>

                  <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                    {blocks.map((b, idx) => (
                      <div
                        key={b.id}
                        draggable
                        onDragStart={() => setDragIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIdx === null || dragIdx === idx) return;
                          setBlocks((prev) => {
                            const next = [...prev];
                            const [moved] = next.splice(dragIdx, 1);
                            next.splice(idx, 0, moved);
                            return next;
                          });
                          setDragIdx(null);
                        }}
                        className="rounded-lg border p-3 space-y-2 bg-muted/20 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold uppercase text-muted-foreground">
                          <span>⋮⋮ {b.type}</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => moveBlock(idx, -1)}
                              className="p-1 hover:text-foreground"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveBlock(idx, 1)}
                              className="p-1 hover:text-foreground"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setBlocks((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1 hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {(b.type === "heading" || b.type === "text") && (
                          <Textarea
                            value={b.text}
                            rows={b.type === "heading" ? 1 : 3}
                            onChange={(e) =>
                              setBlocks((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, text: e.target.value } as EmailBlock : item
                                )
                              )
                            }
                          />
                        )}
                        {b.type === "button" && (
                          <div className="grid grid-cols-2 gap-2">
                            <Input
                              value={b.label}
                              placeholder="Button label"
                              onChange={(e) =>
                                setBlocks((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, label: e.target.value } as EmailBlock : item
                                  )
                                )
                              }
                            />
                            <Input
                              value={b.url}
                              placeholder="https://..."
                              onChange={(e) =>
                                setBlocks((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, url: e.target.value } as EmailBlock : item
                                  )
                                )
                              }
                            />
                          </div>
                        )}
                        {b.type === "image" && (
                          <Input
                            value={b.src}
                            placeholder="Image URL"
                            onChange={(e) =>
                              setBlocks((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, src: e.target.value } as EmailBlock : item
                                )
                              )
                            }
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <Textarea
                  value={rawHtml}
                  onChange={(e) => setRawHtml(e.target.value)}
                  rows={18}
                  className="font-mono text-xs"
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rendered Preview</CardTitle>
              <CardDescription>
                Supports {`{{first_name}}`}, {`{{last_name}}`}, {`{{city}}`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <iframe
                title="Editor Preview"
                srcDoc={activeHtml}
                className="w-full h-[520px] rounded-lg border bg-white"
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: SENDING DOMAINS WIZARD */}
      {tab === "domains" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Globe className="h-4 w-4" />
                Add Sending Domain
              </CardTitle>
              <CardDescription>
                Generates required SPF, DKIM & DMARC DNS records
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddDomain} className="space-y-3">
                <div>
                  <Label>Subdomain / Domain</Label>
                  <Input
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    placeholder="mail.yourcompany.com"
                    required
                  />
                </div>
                <div>
                  <Label>Email Provider</Label>
                  <select
                    value={domainProvider}
                    onChange={(e) => setDomainProvider(e.target.value)}
                    className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="SES">Amazon SES</option>
                    <option value="RESEND">Resend</option>
                    <option value="BREVO">Brevo</option>
                    <option value="SENDGRID">SendGrid</option>
                  </select>
                </div>
                <Button type="submit" className="w-full">
                  Generate DNS Records
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Configured Sending Domains</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {domains.map((d) => (
                <div key={d.id} className="rounded-lg border p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{d.domain}</span>
                      <Badge variant="outline">{d.provider}</Badge>
                      <Badge variant={d.status === "VERIFIED" ? "success" : "warning"}>
                        {d.status}
                      </Badge>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleVerifyDomain(d.id, false)}
                      >
                        Check DNS
                      </Button>
                      {d.status !== "VERIFIED" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleVerifyDomain(d.id, true)}
                        >
                          Mark Verified (Dev)
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 text-xs font-mono">
                    <div className="rounded bg-muted/40 p-2">
                      <span className="font-bold">SPF (TXT @ {d.domain}):</span>{" "}
                      {d.spfRecord}
                    </div>
                    <div className="rounded bg-muted/40 p-2">
                      <span className="font-bold">DMARC (TXT @ _dmarc.{d.domain}):</span>{" "}
                      {d.dmarcRecord}
                    </div>
                    {d.dkimTokens?.map((tok, i) => (
                      <div key={i} className="rounded bg-muted/40 p-2 break-all">
                        <span className="font-bold">DKIM ({tok.type}):</span> {tok.name} →{" "}
                        {tok.value}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

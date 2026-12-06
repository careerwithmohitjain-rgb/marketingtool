"use client";

import * as React from "react";
import {
  Send,
  Download,
  RefreshCw,
  Plus,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Settings,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractTemplateVariables, renderWhatsAppPreview } from "@/lib/whatsapp-cloud";

interface TemplateRow {
  id: string;
  name: string;
  category: string;
  language: string;
  status: string;
  headerType: "NONE" | "TEXT" | "IMAGE" | "DOCUMENT";
  headerContent: string | null;
  bodyText: string;
  footerText: string | null;
  buttons: Array<{ type: string; text: string; url?: string; phone_number?: string }>;
}

interface CampaignRow {
  id: string;
  name: string;
  status: string;
  totalRecipients: number;
  sentCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  repliedCount: number;
  optedOutCount: number;
  createdAt: string;
  template: { name: string; language: string };
  segment: { name: string } | null;
}

interface ThreadRow {
  phone: string;
  contact: { firstName: string; lastName: string; city: string | null } | null;
  lastMessageAt: string;
  unreadCount: number;
  optedOut: boolean;
  messages: Array<{
    id: string;
    direction: "INBOUND" | "OUTBOUND";
    body: string;
    isOptOutKeyword: boolean;
    createdAt: string;
  }>;
}

export default function WhatsAppPage() {
  const [tab, setTab] = React.useState<"campaigns" | "templates" | "inbox" | "settings">(
    "campaigns"
  );
  const [templates, setTemplates] = React.useState<TemplateRow[]>([]);
  const [campaigns, setCampaigns] = React.useState<CampaignRow[]>([]);
  const [segments, setSegments] = React.useState<
    Array<{ id: string; name: string; whatsappEligibleCount: number }>
  >([]);
  const [threads, setThreads] = React.useState<ThreadRow[]>([]);
  const [selectedPhone, setSelectedPhone] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  // Campaign Builder state
  const [campName, setCampName] = React.useState("");
  const [campTemplateId, setCampTemplateId] = React.useState("");
  const [campSegmentId, setCampSegmentId] = React.useState("");
  const [varMap, setVarMap] = React.useState<Record<string, string>>({});
  const [headerMediaUrl, setHeaderMediaUrl] = React.useState("");
  const [sendNow, setSendNow] = React.useState(true);
  const [scheduledAt, setScheduledAt] = React.useState("");

  // Template Builder state
  const [tplName, setTplName] = React.useState("");
  const [tplCat, setTplCat] = React.useState<"MARKETING" | "UTILITY" | "AUTHENTICATION">(
    "MARKETING"
  );
  const [tplLang, setTplLang] = React.useState("en_US");
  const [tplHeaderType, setTplHeaderType] = React.useState<
    "NONE" | "TEXT" | "IMAGE" | "DOCUMENT"
  >("TEXT");
  const [tplHeaderContent, setTplHeaderContent] = React.useState("");
  const [tplBody, setTplBody] = React.useState(
    "Hi {{1}}, we have a special update for our {{2}} customers!"
  );
  const [tplFooter, setTplFooter] = React.useState("Reply STOP to opt out");
  const [tplButtonType, setTplButtonType] = React.useState<
    "NONE" | "QUICK_REPLY" | "URL" | "PHONE_NUMBER"
  >("QUICK_REPLY");
  const [tplButtonText, setTplButtonText] = React.useState("Learn More");
  const [tplButtonValue, setTplButtonValue] = React.useState("");
  const [submitToMeta, setSubmitToMeta] = React.useState(false);

  // Settings state
  const [accessToken, setAccessToken] = React.useState("");
  const [phoneNumberId, setPhoneNumberId] = React.useState("");
  const [wabaId, setWabaId] = React.useState("");
  const [messagingTier, setMessagingTier] = React.useState("TIER_250");
  const [skipRemoteVerify, setSkipRemoteVerify] = React.useState(false);
  const [configSummary, setConfigSummary] = React.useState<{
    displayPhoneNumber?: string;
    verifiedName?: string;
    messagingTier?: string;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    const [tRes, cRes, sRes, iRes, cfgRes] = await Promise.all([
      fetch("/api/whatsapp/templates"),
      fetch("/api/whatsapp/campaigns"),
      fetch("/api/segments"),
      fetch("/api/whatsapp/inbox"),
      fetch("/api/whatsapp/settings"),
    ]);

    if (tRes.ok) {
      const td = await tRes.json();
      setTemplates(td.templates || []);
      const firstApproved = (td.templates || []).find(
        (t: TemplateRow) => t.status === "APPROVED"
      );
      if (firstApproved && !campTemplateId) setCampTemplateId(firstApproved.id);
    }
    if (cRes.ok) setCampaigns((await cRes.json()).campaigns || []);
    if (sRes.ok) setSegments((await sRes.json()).segments || []);
    if (iRes.ok) {
      const idata = await iRes.json();
      setThreads(idata.threads || []);
      if (!selectedPhone && idata.threads?.length > 0) {
        setSelectedPhone(idata.threads[0].phone);
      }
    }
    if (cfgRes.ok) {
      const cfg = (await cfgRes.json()).config;
      if (cfg) {
        setConfigSummary(cfg);
        setPhoneNumberId(cfg.phoneNumberId || "");
        setWabaId(cfg.wabaId || "");
        setMessagingTier(cfg.messagingTier || "TIER_250");
      }
    }
  }, [campTemplateId, selectedPhone]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const approvedTemplates = templates.filter((t) => t.status === "APPROVED");
  const selectedTemplate = approvedTemplates.find((t) => t.id === campTemplateId);
  const templateVars = selectedTemplate
    ? extractTemplateVariables(selectedTemplate.bodyText)
    : [];
  const preview = selectedTemplate
    ? renderWhatsAppPreview(selectedTemplate.bodyText, varMap, {
        firstName: "Riya",
        lastName: "Sharma",
        city: "Mumbai",
        email: "riya@example.com",
      })
    : null;

  async function handleLaunchCampaign(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/whatsapp/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: campName,
        templateId: campTemplateId,
        segmentId: campSegmentId || null,
        variableMapping: varMap,
        headerMediaUrl: headerMediaUrl || null,
        sendNow,
        scheduledAt: sendNow ? null : scheduledAt,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to launch campaign" });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Campaign queued for ${data.eligibilitySummary.eligible} consented contacts (${data.eligibilitySummary.skippedNoConsent} skipped without consent, ${data.eligibilitySummary.skippedSuppressed} suppressed).`,
    });
    setCampName("");
    loadData();
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const buttons =
      tplButtonType === "NONE" || !tplButtonText.trim()
        ? []
        : [
            {
              type: tplButtonType,
              text: tplButtonText.trim(),
              ...(tplButtonType === "URL" ? { url: tplButtonValue.trim() } : {}),
              ...(tplButtonType === "PHONE_NUMBER"
                ? { phone_number: tplButtonValue.trim() }
                : {}),
            },
          ];

    const res = await fetch("/api/whatsapp/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tplName,
        category: tplCat,
        language: tplLang,
        headerType: tplHeaderType,
        headerContent: tplHeaderContent || null,
        bodyText: tplBody,
        footerText: tplFooter || null,
        buttons,
        submitToMeta,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to create template" });
      return;
    }
    setFeedback({ type: "ok", msg: `Template "${data.template.name}" saved (${data.template.status}).` });
    setTplName("");
    loadData();
  }

  async function handleSyncTemplates() {
    setFeedback(null);
    const res = await fetch("/api/whatsapp/templates", { method: "PATCH" });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Sync failed" });
      return;
    }
    setFeedback({ type: "ok", msg: `Synced ${data.syncedCount} templates from Meta.` });
    loadData();
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/whatsapp/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accessToken,
        phoneNumberId,
        wabaId,
        messagingTier,
        skipRemoteVerify,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to connect WhatsApp" });
      return;
    }
    setFeedback({ type: "ok", msg: "WhatsApp Business Cloud API credentials saved." });
    loadData();
  }

  async function handleSendInboxReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPhone || !replyText.trim()) return;
    setFeedback(null);
    const res = await fetch("/api/whatsapp/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: selectedPhone, text: replyText }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Reply failed" });
      return;
    }
    setReplyText("");
    loadData();
  }

  const activeThread = threads.find((t) => t.phone === selectedPhone);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">WhatsApp Bulk Campaigns</h1>
          <p className="text-sm text-muted-foreground">
            Official Meta WhatsApp Business Cloud API with template approvals, rate-limited
            queues, and STOP auto-suppression.
          </p>
        </div>
        {configSummary && (
          <Badge variant="success" className="w-fit">
            Connected: {configSummary.displayPhoneNumber || configSummary.verifiedName || "WABA"} (
            {configSummary.messagingTier})
          </Badge>
        )}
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
          { id: "campaigns", label: "Campaigns & Builder" },
          { id: "templates", label: `Templates (${templates.length})` },
          { id: "inbox", label: `Inbox (${threads.length})` },
          { id: "settings", label: "Cloud API Settings" },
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

      {/* TAB 1: CAMPAIGNS & BUILDER */}
      {tab === "campaigns" && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Launch WhatsApp Campaign</CardTitle>
                <CardDescription>
                  Select an approved Meta template, map variables, and choose a consented segment.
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
                        placeholder="January VIP Flash Sale"
                        required
                      />
                    </div>
                    <div>
                      <Label>Approved Template</Label>
                      <select
                        value={campTemplateId}
                        onChange={(e) => setCampTemplateId(e.target.value)}
                        className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                        required
                      >
                        <option value="">-- Select Approved Template --</option>
                        {approvedTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.language})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label>Target Segment</Label>
                      <select
                        value={campSegmentId}
                        onChange={(e) => setCampSegmentId(e.target.value)}
                        className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                      >
                        <option value="">All WhatsApp-Consented Contacts</option>
                        {segments.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.whatsappEligibleCount} eligible)
                          </option>
                        ))}
                      </select>
                    </div>
                    {(selectedTemplate?.headerType === "IMAGE" ||
                      selectedTemplate?.headerType === "DOCUMENT") && (
                      <div>
                        <Label>Header {selectedTemplate.headerType} URL</Label>
                        <Input
                          value={headerMediaUrl}
                          onChange={(e) => setHeaderMediaUrl(e.target.value)}
                          placeholder="https://cdn.example.com/banner.jpg"
                        />
                      </div>
                    )}
                  </div>

                  {templateVars.length > 0 && (
                    <div className="rounded-lg border p-3 space-y-2 bg-muted/30">
                      <p className="text-xs font-semibold">Variable Mapping</p>
                      <div className="grid sm:grid-cols-3 gap-3">
                        {templateVars.map((v) => (
                          <div key={v}>
                            <Label className="text-xs">Variable {`{{${v}}}`}</Label>
                            <select
                              value={varMap[v] || "firstName"}
                              onChange={(e) =>
                                setVarMap((prev) => ({ ...prev, [v]: e.target.value }))
                              }
                              className="w-full h-8 rounded-md border bg-background px-2 text-xs"
                            >
                              <option value="firstName">First Name</option>
                              <option value="lastName">Last Name</option>
                              <option value="fullName">Full Name</option>
                              <option value="city">City</option>
                              <option value="email">Email</option>
                              <option value="plan">Custom: plan</option>
                              <option value="company">Custom: company</option>
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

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

                  <Button type="submit" disabled={!campTemplateId}>
                    <Send className="h-4 w-4" />
                    {sendNow ? "Queue & Send Campaign" : "Schedule Campaign"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Live Preview */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">WhatsApp Preview</CardTitle>
                <CardDescription>Sample contact rendering</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-xl bg-emerald-950/10 dark:bg-emerald-950/30 border p-4 space-y-2">
                  {selectedTemplate ? (
                    <div className="rounded-lg bg-card border p-3 shadow-sm space-y-2 text-sm">
                      {selectedTemplate.headerType === "TEXT" &&
                        selectedTemplate.headerContent && (
                          <p className="font-bold text-xs">{selectedTemplate.headerContent}</p>
                        )}
                      {(selectedTemplate.headerType === "IMAGE" ||
                        selectedTemplate.headerType === "DOCUMENT") && (
                        <div className="rounded bg-muted p-2 text-xs text-muted-foreground">
                          [{selectedTemplate.headerType} Header Attachment]
                        </div>
                      )}
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {preview?.renderedBody}
                      </p>
                      {selectedTemplate.footerText && (
                        <p className="text-[11px] text-muted-foreground">
                          {selectedTemplate.footerText}
                        </p>
                      )}
                      {selectedTemplate.buttons?.length > 0 && (
                        <div className="pt-2 border-t space-y-1">
                          {selectedTemplate.buttons.map((b, idx) => (
                            <div
                              key={idx}
                              className="text-center text-xs font-medium text-primary py-1 rounded bg-primary/10"
                            >
                              {b.text}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Select an approved template to preview.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Campaign Reports Table */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Campaign Reports</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4">Campaign</th>
                      <th className="py-2 pr-4">Template</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Sent</th>
                      <th className="py-2 pr-4">Delivered</th>
                      <th className="py-2 pr-4">Read</th>
                      <th className="py-2 pr-4">Replied</th>
                      <th className="py-2 pr-4">Failed / OptOut</th>
                      <th className="py-2">Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="py-2.5 pr-4 font-medium">{c.name}</td>
                        <td className="py-2.5 pr-4 text-xs">{c.template.name}</td>
                        <td className="py-2.5 pr-4">
                          <Badge variant={c.status === "COMPLETED" ? "success" : "secondary"}>
                            {c.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-4">{c.sentCount}</td>
                        <td className="py-2.5 pr-4">{c.deliveredCount}</td>
                        <td className="py-2.5 pr-4">{c.readCount}</td>
                        <td className="py-2.5 pr-4">{c.repliedCount}</td>
                        <td className="py-2.5 pr-4 text-xs">
                          {c.failedCount} / {c.optedOutCount}
                        </td>
                        <td className="py-2.5">
                          <Button variant="outline" size="sm" asChild>
                            <a href={`/api/whatsapp/campaigns/${c.id}/export`}>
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

      {/* TAB 2: TEMPLATES MANAGER */}
      {tab === "templates" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base">Create WhatsApp Template</CardTitle>
              <CardDescription>Supports variables, media headers & buttons</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateTemplate} className="space-y-3">
                <div>
                  <Label>Template Name (lowercase_underscore)</Label>
                  <Input
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="spring_promo_2026"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Category</Label>
                    <select
                      value={tplCat}
                      onChange={(e) => setTplCat(e.target.value as typeof tplCat)}
                      className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                    >
                      <option value="MARKETING">MARKETING</option>
                      <option value="UTILITY">UTILITY</option>
                      <option value="AUTHENTICATION">AUTHENTICATION</option>
                    </select>
                  </div>
                  <div>
                    <Label>Language</Label>
                    <Input value={tplLang} onChange={(e) => setTplLang(e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Header Type</Label>
                    <select
                      value={tplHeaderType}
                      onChange={(e) =>
                        setTplHeaderType(e.target.value as typeof tplHeaderType)
                      }
                      className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                    >
                      <option value="NONE">NONE</option>
                      <option value="TEXT">TEXT</option>
                      <option value="IMAGE">IMAGE</option>
                      <option value="DOCUMENT">DOCUMENT (PDF)</option>
                    </select>
                  </div>
                  {tplHeaderType !== "NONE" && (
                    <div>
                      <Label>Header Value / Sample URL</Label>
                      <Input
                        value={tplHeaderContent}
                        onChange={(e) => setTplHeaderContent(e.target.value)}
                        placeholder={
                          tplHeaderType === "TEXT" ? "VIP Offer" : "https://..."
                        }
                      />
                    </div>
                  )}
                </div>
                <div>
                  <Label>Body Text (use {`{{1}}`}, {`{{2}}`})</Label>
                  <Textarea
                    value={tplBody}
                    onChange={(e) => setTplBody(e.target.value)}
                    rows={4}
                    required
                  />
                </div>
                <div>
                  <Label>Footer Text</Label>
                  <Input value={tplFooter} onChange={(e) => setTplFooter(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Button Type</Label>
                    <select
                      value={tplButtonType}
                      onChange={(e) =>
                        setTplButtonType(e.target.value as typeof tplButtonType)
                      }
                      className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                    >
                      <option value="NONE">No Button</option>
                      <option value="QUICK_REPLY">Quick Reply</option>
                      <option value="URL">Website URL</option>
                      <option value="PHONE_NUMBER">Call Phone</option>
                    </select>
                  </div>
                  {tplButtonType !== "NONE" && (
                    <div>
                      <Label>Button Label</Label>
                      <Input
                        value={tplButtonText}
                        onChange={(e) => setTplButtonText(e.target.value)}
                      />
                    </div>
                  )}
                </div>
                {(tplButtonType === "URL" || tplButtonType === "PHONE_NUMBER") && (
                  <div>
                    <Label>{tplButtonType === "URL" ? "Button URL" : "Phone Number"}</Label>
                    <Input
                      value={tplButtonValue}
                      onChange={(e) => setTplButtonValue(e.target.value)}
                      placeholder={
                        tplButtonType === "URL" ? "https://example.com" : "+14155550100"
                      }
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitToMeta}
                    onChange={(e) => setSubmitToMeta(e.target.checked)}
                  />
                  <span>Submit directly to Meta for approval</span>
                </label>

                <Button type="submit" className="w-full">
                  <Plus className="h-4 w-4" />
                  Create Template
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Template Library</CardTitle>
                <CardDescription>Sync approval status directly from Meta WABA</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={handleSyncTemplates}>
                <RefreshCw className="h-4 w-4" />
                Sync Statuses
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {templates.map((t) => (
                <div key={t.id} className="rounded-lg border p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{t.name}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {t.language}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {t.category}
                      </Badge>
                    </div>
                    <Badge
                      variant={
                        t.status === "APPROVED"
                          ? "success"
                          : t.status === "REJECTED"
                            ? "destructive"
                            : "warning"
                      }
                    >
                      {t.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{t.bodyText}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: INBOX */}
      {tab === "inbox" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base">Conversations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {threads.map((th) => (
                <button
                  key={th.phone}
                  onClick={() => setSelectedPhone(th.phone)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors ${
                    selectedPhone === th.phone ? "border-primary bg-primary/5" : "hover:bg-accent"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm">
                      {th.contact
                        ? `${th.contact.firstName} ${th.contact.lastName}`.trim()
                        : th.phone}
                    </span>
                    {th.optedOut && <Badge variant="destructive">STOPPED</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {th.messages[th.messages.length - 1]?.body}
                  </p>
                </button>
              ))}
              {threads.length === 0 && (
                <p className="text-xs text-muted-foreground">No incoming replies yet.</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                {activeThread
                  ? `${
                      activeThread.contact
                        ? `${activeThread.contact.firstName} ${activeThread.contact.lastName}`
                        : activeThread.phone
                    } (${activeThread.phone})`
                  : "Select a conversation"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeThread ? (
                <>
                  <div className="space-y-2 max-h-80 overflow-y-auto p-3 rounded-lg border bg-muted/20">
                    {activeThread.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[80%] rounded-lg p-2.5 text-sm ${
                          m.direction === "OUTBOUND"
                            ? "ml-auto bg-primary text-primary-foreground"
                            : "bg-card border"
                        }`}
                      >
                        <p>{m.body}</p>
                        {m.isOptOutKeyword && (
                          <p className="text-[10px] text-destructive font-semibold mt-1">
                            Auto-suppressed via STOP keyword
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendInboxReply} className="flex gap-2">
                    <Input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        activeThread.optedOut
                          ? "Contact opted out (replies blocked)"
                          : "Type reply..."
                      }
                      disabled={activeThread.optedOut}
                    />
                    <Button type="submit" disabled={activeThread.optedOut}>
                      Send
                    </Button>
                  </form>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Choose a thread on the left to view replies.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: SETTINGS */}
      {tab === "settings" && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Settings className="h-4 w-4" />
                WhatsApp Business Cloud API Credentials
              </CardTitle>
              <CardDescription>
                Connect your official Meta WABA ID, Phone Number ID, and Permanent System
                User Token.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-3.5">
                <div>
                  <Label>Meta System User Access Token</Label>
                  <Input
                    type="password"
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    placeholder="EAAG..."
                    required
                  />
                </div>
                <div>
                  <Label>Phone Number ID</Label>
                  <Input
                    value={phoneNumberId}
                    onChange={(e) => setPhoneNumberId(e.target.value)}
                    placeholder="102938475610293"
                    required
                  />
                </div>
                <div>
                  <Label>WhatsApp Business Account (WABA) ID</Label>
                  <Input
                    value={wabaId}
                    onChange={(e) => setWabaId(e.target.value)}
                    placeholder="998877665544332"
                    required
                  />
                </div>
                <div>
                  <Label>Meta Messaging Tier</Label>
                  <select
                    value={messagingTier}
                    onChange={(e) => setMessagingTier(e.target.value)}
                    className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="TIER_250">TIER_250 (250/day)</option>
                    <option value="TIER_1K">TIER_1K (1,000/day)</option>
                    <option value="TIER_10K">TIER_10K (10,000/day)</option>
                    <option value="TIER_100K">TIER_100K (100,000/day)</option>
                    <option value="UNLIMITED">UNLIMITED</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipRemoteVerify}
                    onChange={(e) => setSkipRemoteVerify(e.target.checked)}
                  />
                  <span>Skip live Meta Graph API ping (sandbox/testing only)</span>
                </label>
                <Button type="submit">Save & Connect Number</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Meta Webhook Configuration</CardTitle>
              <CardDescription>
                Paste this callback URL into your Meta App Dashboard → WhatsApp → Configuration.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-lg border p-3 bg-muted/40">
                <p className="text-xs text-muted-foreground">Callback URL</p>
                <code className="text-xs break-all font-mono">
                  {typeof window !== "undefined"
                    ? `${window.location.origin}/api/webhooks/whatsapp`
                    : "/api/webhooks/whatsapp"}
                </code>
              </div>
              <div className="rounded-lg border p-3 bg-muted/40">
                <p className="text-xs text-muted-foreground">Subscribed Fields</p>
                <p className="text-xs font-mono">messages</p>
              </div>
              <p className="text-xs text-muted-foreground">
                Verify token is configured via <code>META_WEBHOOK_VERIFY_TOKEN</code> in your
                environment variables. Incoming &quot;STOP&quot; replies automatically suppress
                the sender.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import {
  Send,
  Download,
  RefreshCw,
  Plus,
  Trash2,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Settings,
  Image as ImageIcon,
  FileText,
  Video,
  Type,
  Upload,
  ClipboardPaste,
  Users,
  Sparkles,
  ExternalLink,
  Phone,
  MousePointerClick,
  UserCheck,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractTemplateVariables, renderWhatsAppPreview } from "@/lib/whatsapp-cloud";
import { parsePastedNumbers } from "@/lib/whatsapp-audience";
import { formatNumber } from "@/lib/utils";

type HeaderType = "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";

interface CustomButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
  text: string;
  url?: string;
  phone_number?: string;
}

interface TemplateRow {
  id: string;
  name: string;
  category: string;
  language: string;
  status: string;
  headerType: HeaderType;
  headerContent: string | null;
  bodyText: string;
  footerText: string | null;
  buttons: CustomButton[];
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
  clickedCount: number;
  leadsCount: number;
  optedOutCount: number;
  createdAt: string;
  template: {
    name: string;
    language: string;
    headerType: HeaderType;
    bodyText: string;
  };
  segment: { name: string } | null;
  messageLogs?: Array<{ errorMessage: string | null }>;
}

interface LeadRow {
  id: string;
  phone: string;
  name: string;
  status: "NEW" | "INTERESTED" | "QUALIFIED" | "CONVERTED" | "OPTED_OUT";
  interactionType: string;
  buttonClicked: string | null;
  lastMessage: string | null;
  notes: string | null;
  score: number;
  lastInteractedAt: string;
  campaign: { id: string; name: string } | null;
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

export default function WhatsAppStudioPage() {
  const [tab, setTab] = React.useState<
    "studio" | "leads" | "templates" | "inbox" | "settings"
  >("studio");
  const [templates, setTemplates] = React.useState<TemplateRow[]>([]);
  const [campaigns, setCampaigns] = React.useState<CampaignRow[]>([]);
  const [segments, setSegments] = React.useState<
    Array<{ id: string; name: string; whatsappEligibleCount: number }>
  >([]);
  const [leads, setLeads] = React.useState<LeadRow[]>([]);
  const [funnel, setFunnel] = React.useState({
    targeted: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    clicked: 0,
    replied: 0,
    optedOut: 0,
  });
  const [stageCounts, setStageCounts] = React.useState({
    total: 0,
    newCount: 0,
    interestedCount: 0,
    qualifiedCount: 0,
    convertedCount: 0,
    optedOutCount: 0,
  });
  const [threads, setThreads] = React.useState<ThreadRow[]>([]);
  const [selectedPhone, setSelectedPhone] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  // Campaign Shooter State
  const [campName, setCampName] = React.useState("");
  const [audienceMode, setAudienceMode] = React.useState<"paste" | "upload" | "segment">(
    "paste"
  );
  const [campSegmentId, setCampSegmentId] = React.useState("");
  const [rawNumbers, setRawNumbers] = React.useState(
    "+919876543210, Riya Sharma, Mumbai\n+14155550101, Liam Chen, San Francisco"
  );
  const [uploadedContacts, setUploadedContacts] = React.useState<
    Array<{ phone: string; firstName: string; lastName: string; city: string | null }>
  >([]);
  const [uploadMeta, setUploadMeta] = React.useState<{
    fileName: string;
    validCount: number;
    invalidCount: number;
    duplicateCount: number;
  } | null>(null);
  const [attestOptIn, setAttestOptIn] = React.useState(true);

  // Message Designer State
  const [designMode, setDesignMode] = React.useState<"custom" | "template">("template");
  const [campTemplateId, setCampTemplateId] = React.useState("");
  const [varMap, setVarMap] = React.useState<Record<string, string>>({
    "1": "firstName",
    "2": "city",
  });

  // Custom Design State
  const [headerType, setHeaderType] = React.useState<HeaderType>("IMAGE");
  const [headerText, setHeaderText] = React.useState("Special Offer Just For You");
  const [headerMediaUrl, setHeaderMediaUrl] = React.useState("");
  const [uploadedMediaName, setUploadedMediaName] = React.useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = React.useState(false);
  const [bodyText, setBodyText] = React.useState(
    "Hi {{1}}, we have an exclusive deal live in {{2}}! Tap the button below to claim yours today."
  );
  const [footerText, setFooterText] = React.useState("Reply STOP to opt out");
  const [buttons, setButtons] = React.useState<CustomButton[]>([
    { type: "QUICK_REPLY", text: "Click Here" },
    { type: "URL", text: "View Offer", url: "https://example.com/offer" },
  ]);
  const [sendNow, setSendNow] = React.useState(true);
  const [scheduledAt, setScheduledAt] = React.useState("");
  const [shooting, setShooting] = React.useState(false);
  const [submittingCustom, setSubmittingCustom] = React.useState(false);

  // Lead CRM & Simulator State
  const [leadStatusFilter, setLeadStatusFilter] = React.useState("");
  const [simCampaignId, setSimCampaignId] = React.useState("");
  const [simPhone, setSimPhone] = React.useState("+919876543210");
  const [simButton, setSimButton] = React.useState("Click Here");
  const [simReply, setSimReply] = React.useState("Interested! Please share details.");

  // Template Manager State
  const [tplName, setTplName] = React.useState("");
  const [tplCat, setTplCat] = React.useState<"MARKETING" | "UTILITY" | "AUTHENTICATION">(
    "MARKETING"
  );
  const [tplLang, setTplLang] = React.useState("en_US");
  const [tplBody, setTplBody] = React.useState("Hi {{1}}, your order from {{2}} is ready!");
  const [submitToMeta, setSubmitToMeta] = React.useState(false);

  // Settings State
  const [accessToken, setAccessToken] = React.useState("");
  const [phoneNumberId, setPhoneNumberId] = React.useState("");
  const [wabaId, setWabaId] = React.useState("");
  const [messagingTier, setMessagingTier] = React.useState("TIER_1K");
  const [skipRemoteVerify, setSkipRemoteVerify] = React.useState(false);
  const [configSummary, setConfigSummary] = React.useState<{
    displayPhoneNumber?: string;
    verifiedName?: string;
    messagingTier?: string;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    const q = leadStatusFilter ? `?status=${leadStatusFilter}` : "";
    const res = await fetch(`/api/whatsapp/bootstrap${q}`);
    if (!res.ok) return;
    const data = await res.json();

    setTemplates(data.templates || []);
    const approvedList = (data.templates || []).filter(
      (t: TemplateRow) => t.status === "APPROVED"
    );
    const preferredTpl =
      approvedList.find((t: TemplateRow) => t.name === "hello_world") ||
      approvedList[0];
    if (preferredTpl && !campTemplateId) setCampTemplateId(preferredTpl.id);

    setCampaigns(data.campaigns || []);
    if (data.campaigns?.length > 0 && !simCampaignId) {
      setSimCampaignId(data.campaigns[0].id);
    }

    setSegments(data.segments || []);
    setLeads(data.leads || []);
    if (data.funnel) setFunnel(data.funnel);
    if (data.stageCounts) setStageCounts(data.stageCounts);

    setThreads(data.threads || []);
    if (!selectedPhone && data.threads?.length > 0) {
      setSelectedPhone(data.threads[0].phone);
    }

    if (data.config) {
      setConfigSummary(data.config);
      setPhoneNumberId(data.config.phoneNumberId || "");
      setWabaId(data.config.wabaId || "");
      setMessagingTier(data.config.messagingTier || "TIER_1K");
    }
  }, [campTemplateId, leadStatusFilter, selectedPhone, simCampaignId]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const pastedPreview = React.useMemo(
    () => parsePastedNumbers(rawNumbers),
    [rawNumbers]
  );

  const approvedTemplates = templates.filter((t) => t.status === "APPROVED");
  const selectedTemplate = approvedTemplates.find((t) => t.id === campTemplateId);
  const activeBody =
    designMode === "custom" ? bodyText : selectedTemplate?.bodyText || "";
  const activeHeaderType: HeaderType =
    designMode === "custom"
      ? headerType
      : selectedTemplate?.headerType || "NONE";
  const activeHeaderText =
    designMode === "custom" ? headerText : selectedTemplate?.headerContent || "";
  const activeFooter =
    designMode === "custom" ? footerText : selectedTemplate?.footerText || "";
  const activeButtons: CustomButton[] =
    designMode === "custom" ? buttons : selectedTemplate?.buttons || [];

  const templateVars = extractTemplateVariables(activeBody);
  const sampleContact = React.useMemo(() => {
    if (audienceMode === "paste" && pastedPreview.valid[0]) {
      return {
        firstName: pastedPreview.valid[0].firstName || "Riya",
        lastName: pastedPreview.valid[0].lastName || "",
        city: pastedPreview.valid[0].city || "Mumbai",
        email: "customer@example.com",
      };
    }
    if (audienceMode === "upload" && uploadedContacts[0]) {
      return {
        firstName: uploadedContacts[0].firstName || "Riya",
        lastName: uploadedContacts[0].lastName || "",
        city: uploadedContacts[0].city || "Mumbai",
        email: "customer@example.com",
      };
    }
    return {
      firstName: "Riya",
      lastName: "Sharma",
      city: "Mumbai",
      email: "riya@example.com",
    };
  }, [audienceMode, pastedPreview.valid, uploadedContacts]);

  const preview = renderWhatsAppPreview(activeBody, varMap, sampleContact);

  async function handleUploadExcel(file: File) {
    setFeedback(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/whatsapp/campaigns/parse-file", {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Could not read Excel/CSV file" });
      return;
    }
    setUploadedContacts(data.contacts || []);
    setUploadMeta({
      fileName: data.fileName,
      validCount: data.validCount,
      invalidCount: data.invalidCount,
      duplicateCount: data.duplicateCount,
    });
    setFeedback({
      type: "ok",
      msg: `Loaded ${data.validCount} valid WhatsApp numbers from ${data.fileName}.`,
    });
  }

  async function handleUploadMedia(file: File) {
    setUploadingMedia(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/whatsapp/media", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Media upload failed" });
        return;
      }
      setHeaderType(data.mediaType);
      setHeaderMediaUrl(data.url);
      setUploadedMediaName(data.fileName);
      setFeedback({
        type: "ok",
        msg: `Uploaded ${data.mediaType.toLowerCase()} "${data.fileName}" successfully.`,
      });
    } finally {
      setUploadingMedia(false);
    }
  }

  function addCustomButton() {
    if (buttons.length >= 3) return;
    setButtons((prev) => [...prev, { type: "QUICK_REPLY", text: "Click Here" }]);
  }

  async function handleSubmitCustomToMeta() {
    setFeedback(null);
    setSubmittingCustom(true);
    try {
      const slugName = (campName || `promo_${Date.now()}`)
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48);

      const res = await fetch("/api/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: slugName || `promo_${Date.now()}`,
          category: "MARKETING",
          language: "en_US",
          headerType,
          headerContent:
            headerType === "TEXT"
              ? headerText || null
              : headerType === "NONE"
                ? null
                : headerMediaUrl || null,
          bodyText,
          footerText: footerText || null,
          buttons: buttons.filter((b) => b.text.trim()),
          submitToMeta: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Meta template submission failed" });
        return;
      }
      setFeedback({
        type: "ok",
        msg: `Submitted "${data.template.name}" (${data.template.status}) to Meta! Wait ~1 min, click Sync Statuses in Templates, then shoot via Saved Templates.`,
      });
      await loadData();
    } finally {
      setSubmittingCustom(false);
    }
  }

  async function handleShootCampaign(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setShooting(true);
    try {
      const res = await fetch("/api/whatsapp/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: campName || `WhatsApp Blast ${new Date().toLocaleDateString()}`,
          audienceMode,
          segmentId: audienceMode === "segment" ? campSegmentId || null : null,
          rawNumbers: audienceMode === "paste" ? rawNumbers : undefined,
          uploadedContacts: audienceMode === "upload" ? uploadedContacts : undefined,
          attestOptIn,
          designMode,
          templateId: designMode === "template" ? campTemplateId : undefined,
          customDesign:
            designMode === "custom"
              ? {
                  headerType,
                  headerText: headerType === "TEXT" ? headerText : null,
                  headerMediaUrl:
                    headerType === "IMAGE" ||
                    headerType === "VIDEO" ||
                    headerType === "DOCUMENT"
                      ? headerMediaUrl
                      : null,
                  bodyText,
                  footerText,
                  buttons: buttons.filter((b) => b.text.trim()),
                }
              : undefined,
          variableMapping: varMap,
          headerMediaUrl: headerMediaUrl || null,
          sendNow,
          scheduledAt: sendNow ? null : scheduledAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Failed to shoot campaign" });
        return;
      }
      setFeedback({
        type: "ok",
        msg: `Campaign "${data.campaign.name}" shot to ${data.eligibilitySummary.eligible} recipients! Track customer interactions & leads in Leads & Analytics.`,
      });
      setCampName("");
      setSimCampaignId(data.campaign.id);
      await loadData();
    } finally {
      setShooting(false);
    }
  }

  async function handleUpdateLead(
    id: string,
    patch: { status?: LeadRow["status"]; notes?: string }
  ) {
    await fetch("/api/whatsapp/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    loadData();
  }

  async function handleSimulateInteraction(type: "BUTTON_CLICK" | "REPLY") {
    if (!simCampaignId || !simPhone.trim()) return;
    setFeedback(null);
    const res = await fetch("/api/whatsapp/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campaignId: simCampaignId,
        phone: simPhone,
        interactionType: type,
        buttonClicked: type === "BUTTON_CLICK" ? simButton : undefined,
        messageText: type === "REPLY" ? simReply : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Simulation failed" });
      return;
    }
    setFeedback({
      type: "ok",
      msg: `Captured interaction from ${data.lead.phone} → Lead pipeline updated (${data.lead.status}).`,
    });
    loadData();
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/whatsapp/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tplName,
        category: tplCat,
        language: tplLang,
        headerType: "NONE",
        bodyText: tplBody,
        buttons: [],
        submitToMeta,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to create template" });
      return;
    }
    setFeedback({ type: "ok", msg: `Template "${data.template.name}" created.` });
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
      setFeedback({ type: "err", msg: data.error || "Connection failed" });
      return;
    }
    setFeedback({ type: "ok", msg: "WhatsApp Cloud API credentials saved." });
    loadData();
  }

  async function handleSendInboxReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPhone || !replyText.trim()) return;
    const res = await fetch("/api/whatsapp/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: selectedPhone, text: replyText }),
    });
    if (res.ok) {
      setReplyText("");
      loadData();
    }
  }

  const activeThread = threads.find((t) => t.phone === selectedPhone);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border bg-gradient-to-r from-emerald-50 via-white to-sky-50 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <MessageSquare className="h-4 w-4" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              WhatsApp Bulk Campaign Studio
            </h1>
          </div>
          <p className="text-sm text-slate-600">
            Paste numbers or upload Excel, attach Photo / PDF / Video + custom buttons,
            shoot campaigns, and convert replies into tracked leads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {configSummary && (
            <Badge variant="success" className="px-3 py-1">
              {configSummary.displayPhoneNumber || configSummary.verifiedName || "WABA"} ·{" "}
              {configSummary.messagingTier}
            </Badge>
          )}
          <Badge variant="outline" className="bg-white px-3 py-1">
            {formatNumber(stageCounts.total)} Leads Captured
          </Badge>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3.5 text-sm shadow-sm ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {[
          { id: "studio", label: "Design & Shoot Campaign", icon: Sparkles },
          {
            id: "leads",
            label: `Interactions & Leads (${stageCounts.total})`,
            icon: TrendingUp,
          },
          { id: "templates", label: `Templates (${templates.length})`, icon: FileText },
          { id: "inbox", label: `Reply Inbox (${threads.length})`, icon: MessageSquare },
          { id: "settings", label: "Cloud API Settings", icon: Settings },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <Button
              key={t.id}
              variant={active ? "default" : "outline"}
              size="sm"
              onClick={() => setTab(t.id as typeof tab)}
              className={
                active
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                  : "bg-white text-slate-700 hover:bg-slate-50"
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </Button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: DESIGN & SHOOT CAMPAIGN                                    */}
      {/* ================================================================= */}
      {tab === "studio" && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Builder (7 cols) */}
          <form onSubmit={handleShootCampaign} className="lg:col-span-7 space-y-5">
            {/* Step 1: Audience */}
            <Card className="bg-white border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-slate-900">
                  1. Choose Audience (Paste Numbers, Excel, or Segment)
                </CardTitle>
                <CardDescription>
                  Auto-normalizes phone numbers, skips duplicates, and enforces opt-out list.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Campaign Name</Label>
                  <Input
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder="e.g. Weekend Flash Sale Blast"
                    className="mt-1 bg-white"
                    required
                  />
                </div>

                {/* Audience Mode Selector */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "paste", label: "Paste Numbers", icon: ClipboardPaste },
                    { id: "upload", label: "Upload Excel / CSV", icon: Upload },
                    { id: "segment", label: "Saved Segment", icon: Users },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = audienceMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAudienceMode(m.id as typeof audienceMode)}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                          active
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {audienceMode === "paste" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs text-slate-600">
                        Paste phone numbers (one per line or comma-separated; optional:
                        phone, name, city)
                      </Label>
                      <Badge variant="secondary">
                        {pastedPreview.valid.length} valid · {pastedPreview.duplicates} dup ·{" "}
                        {pastedPreview.invalid.length} invalid
                      </Badge>
                    </div>
                    <Textarea
                      value={rawNumbers}
                      onChange={(e) => setRawNumbers(e.target.value)}
                      rows={4}
                      placeholder="+919876543210, Riya Sharma, Mumbai&#10;9822334455, Priya"
                      className="font-mono text-xs bg-slate-50"
                    />
                  </div>
                )}

                {audienceMode === "upload" && (
                  <div className="space-y-3">
                    <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center cursor-pointer hover:border-emerald-500 hover:bg-emerald-50/30 transition-colors">
                      <Upload className="h-7 w-7 text-emerald-600 mb-2" />
                      <span className="text-sm font-semibold text-slate-800">
                        Click to upload Excel (.xlsx) or CSV file
                      </span>
                      <span className="text-xs text-slate-500 mt-0.5">
                        Auto-detects Phone / WhatsApp, Name, and City columns
                      </span>
                      <input
                        type="file"
                        accept=".xlsx,.csv"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadExcel(f);
                        }}
                      />
                    </label>
                    {uploadMeta && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex flex-wrap justify-between gap-2">
                        <span className="font-semibold">{uploadMeta.fileName}</span>
                        <span>
                          {uploadMeta.validCount} ready · {uploadMeta.duplicateCount}{" "}
                          duplicates · {uploadMeta.invalidCount} invalid skipped
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {audienceMode === "segment" && (
                  <div>
                    <Label>Select Consented Segment</Label>
                    <select
                      value={campSegmentId}
                      onChange={(e) => setCampSegmentId(e.target.value)}
                      className="mt-1 w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="">All WhatsApp-Consented Contacts</option>
                      {segments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.whatsappEligibleCount} eligible)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(audienceMode === "paste" || audienceMode === "upload") && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attestOptIn}
                      onChange={(e) => setAttestOptIn(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm these contacts opted in to receive WhatsApp messages from our
                      business (no purchased or scraped lists).
                    </span>
                  </label>
                )}
              </CardContent>
            </Card>

            {/* Step 2: Design Message, Media & Buttons */}
            <Card className="bg-white border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base text-slate-900">
                      2. Design Message, Media & Buttons
                    </CardTitle>
                    <CardDescription>
                      Upload Photo, PDF, or Video and customize interactive CTA buttons
                    </CardDescription>
                  </div>
                  <div className="flex rounded-lg border p-0.5 bg-slate-100">
                    <button
                      type="button"
                      onClick={() => setDesignMode("custom")}
                      className={`px-3 py-1 rounded-md text-xs font-semibold ${
                        designMode === "custom"
                          ? "bg-white text-emerald-700 shadow-sm"
                          : "text-slate-600"
                      }`}
                    >
                      Custom Designer
                    </button>
                    <button
                      type="button"
                      onClick={() => setDesignMode("template")}
                      className={`px-3 py-1 rounded-md text-xs font-semibold ${
                        designMode === "template"
                          ? "bg-white text-emerald-700 shadow-sm"
                          : "text-slate-600"
                      }`}
                    >
                      Saved Templates
                    </button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {designMode === "template" ? (
                  <div className="space-y-3">
                    <div>
                      <Label>Choose Approved Meta Template</Label>
                      <select
                        value={campTemplateId}
                        onChange={(e) => setCampTemplateId(e.target.value)}
                        className="mt-1 w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="">-- Select Template --</option>
                        {approvedTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.language})
                          </option>
                        ))}
                      </select>
                    </div>
                    {(selectedTemplate?.headerType === "IMAGE" ||
                      selectedTemplate?.headerType === "VIDEO" ||
                      selectedTemplate?.headerType === "DOCUMENT") && (
                      <div className="grid sm:grid-cols-2 gap-2.5 rounded-xl border bg-slate-50 p-3">
                        <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-400 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 cursor-pointer hover:bg-emerald-50">
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {uploadingMedia
                              ? "Uploading..."
                              : uploadedMediaName
                                ? `Uploaded: ${uploadedMediaName}`
                                : `Upload ${selectedTemplate.headerType}`}
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadMedia(f);
                            }}
                          />
                        </label>
                        <Input
                          value={headerMediaUrl}
                          onChange={(e) => setHeaderMediaUrl(e.target.value)}
                          placeholder="Or paste HTTPS media URL..."
                          className="bg-white text-xs"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span>
                        <strong>Live Meta Rule:</strong> Submit your custom design to Meta for quick approval (~1 min), or switch to <strong>Saved Templates</strong> (like <code>hello_world</code>) to shoot right now.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={submittingCustom}
                        onClick={handleSubmitCustomToMeta}
                        className="shrink-0 bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                      >
                        {submittingCustom ? "Submitting..." : "Submit Design to Meta"}
                      </Button>
                    </div>
                    {/* Header Attachment Picker */}
                    <div className="space-y-2">
                      <Label>Header Attachment (Photo / Video / PDF / Text)</Label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { id: "NONE", label: "None", icon: Type },
                          { id: "IMAGE", label: "Photo", icon: ImageIcon },
                          { id: "VIDEO", label: "Video", icon: Video },
                          { id: "DOCUMENT", label: "PDF", icon: FileText },
                          { id: "TEXT", label: "Title", icon: Type },
                        ].map((ht) => {
                          const Icon = ht.icon;
                          const active = headerType === ht.id;
                          return (
                            <button
                              key={ht.id}
                              type="button"
                              onClick={() => setHeaderType(ht.id as HeaderType)}
                              className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-xs font-medium transition-colors ${
                                active
                                  ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                              <span>{ht.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {headerType === "TEXT" && (
                        <Input
                          value={headerText}
                          onChange={(e) => setHeaderText(e.target.value)}
                          placeholder="Bold header title..."
                          className="bg-white"
                        />
                      )}

                      {(headerType === "IMAGE" ||
                        headerType === "VIDEO" ||
                        headerType === "DOCUMENT") && (
                        <div className="grid sm:grid-cols-2 gap-2.5 rounded-xl border bg-slate-50 p-3">
                          <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-400 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 cursor-pointer hover:bg-emerald-50">
                            <Upload className="h-3.5 w-3.5" />
                            <span>
                              {uploadingMedia
                                ? "Uploading..."
                                : uploadedMediaName
                                  ? `Uploaded: ${uploadedMediaName}`
                                  : `Upload ${
                                      headerType === "IMAGE"
                                        ? "Photo (JPG/PNG)"
                                        : headerType === "VIDEO"
                                          ? "Video (MP4)"
                                          : "PDF File"
                                    }`}
                            </span>
                            <input
                              type="file"
                              accept={
                                headerType === "IMAGE"
                                  ? "image/jpeg,image/png,image/webp"
                                  : headerType === "VIDEO"
                                    ? "video/mp4,video/quicktime,video/webm"
                                    : "application/pdf"
                              }
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadMedia(f);
                              }}
                            />
                          </label>
                          <Input
                            value={headerMediaUrl}
                            onChange={(e) => setHeaderMediaUrl(e.target.value)}
                            placeholder="Or paste public media HTTPS URL..."
                            className="bg-white text-xs"
                          />
                        </div>
                      )}
                    </div>

                    {/* Message Body */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label>Message Body</Label>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBodyText((b) => `${b} {{1}}`)}
                            className="rounded border bg-slate-50 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                          >
                            + Name {`{{1}}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBodyText((b) => `${b} {{2}}`)}
                            className="rounded border bg-slate-50 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                          >
                            + City {`{{2}}`}
                          </button>
                        </div>
                      </div>
                      <Textarea
                        value={bodyText}
                        onChange={(e) => setBodyText(e.target.value)}
                        rows={4}
                        className="bg-white"
                        required
                      />
                    </div>

                    <div>
                      <Label className="text-xs">Footer Note</Label>
                      <Input
                        value={footerText}
                        onChange={(e) => setFooterText(e.target.value)}
                        className="mt-1 bg-white text-xs"
                      />
                    </div>

                    {/* Customized Buttons */}
                    <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">
                          Interactive Buttons ({buttons.length}/3)
                        </Label>
                        {buttons.length < 3 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={addCustomButton}
                            className="h-7 text-xs bg-white"
                          >
                            <Plus className="h-3 w-3" />
                            Add Button
                          </Button>
                        )}
                      </div>

                      {buttons.map((btn, idx) => (
                        <div
                          key={idx}
                          className="grid sm:grid-cols-12 gap-2 items-center bg-white rounded-lg border p-2"
                        >
                          <select
                            value={btn.type}
                            onChange={(e) =>
                              setButtons((prev) =>
                                prev.map((b, i) =>
                                  i === idx
                                    ? {
                                        ...b,
                                        type: e.target.value as CustomButton["type"],
                                      }
                                    : b
                                )
                              )
                            }
                            className="sm:col-span-3 h-8 rounded border bg-white px-2 text-xs"
                          >
                            <option value="QUICK_REPLY">Quick Reply</option>
                            <option value="URL">Website Link</option>
                            <option value="PHONE_NUMBER">Call Phone</option>
                          </select>
                          <Input
                            value={btn.text}
                            onChange={(e) =>
                              setButtons((prev) =>
                                prev.map((b, i) =>
                                  i === idx ? { ...b, text: e.target.value } : b
                                )
                              )
                            }
                            placeholder="Button text (e.g. Click Here)"
                            className="sm:col-span-4 h-8 text-xs"
                          />
                          {btn.type === "URL" ? (
                            <Input
                              value={btn.url || ""}
                              onChange={(e) =>
                                setButtons((prev) =>
                                  prev.map((b, i) =>
                                    i === idx ? { ...b, url: e.target.value } : b
                                  )
                                )
                              }
                              placeholder="https://yoursite.com"
                              className="sm:col-span-4 h-8 text-xs"
                            />
                          ) : btn.type === "PHONE_NUMBER" ? (
                            <Input
                              value={btn.phone_number || ""}
                              onChange={(e) =>
                                setButtons((prev) =>
                                  prev.map((b, i) =>
                                    i === idx
                                      ? { ...b, phone_number: e.target.value }
                                      : b
                                  )
                                )
                              }
                              placeholder="+919876543210"
                              className="sm:col-span-4 h-8 text-xs"
                            />
                          ) : (
                            <span className="sm:col-span-4 text-[11px] text-slate-400 px-1">
                              Tracks click as Lead
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setButtons((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="sm:col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {templateVars.length > 0 && (
                  <div className="grid sm:grid-cols-3 gap-2 rounded-lg border bg-slate-50 p-3">
                    {templateVars.map((v) => (
                      <div key={v}>
                        <Label className="text-[11px]">Map {`{{${v}}}`} to</Label>
                        <select
                          value={varMap[v] || "firstName"}
                          onChange={(e) =>
                            setVarMap((prev) => ({ ...prev, [v]: e.target.value }))
                          }
                          className="mt-1 w-full h-8 rounded border bg-white px-2 text-xs"
                        >
                          <option value="firstName">First Name</option>
                          <option value="fullName">Full Name</option>
                          <option value="city">City</option>
                          <option value="phone">Phone</option>
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                {/* Send Timing + Shoot CTA */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t">
                  <div className="flex items-center gap-4 text-sm">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={sendNow}
                        onChange={() => setSendNow(true)}
                      />
                      <span>Shoot Now</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={!sendNow}
                        onChange={() => setSendNow(false)}
                      />
                      <span>Schedule</span>
                    </label>
                    {!sendNow && (
                      <Input
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        className="w-auto h-8 text-xs"
                        required
                      />
                    )}
                  </div>

                  <Button
                    type="submit"
                    disabled={shooting}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-6"
                  >
                    <Send className="h-4 w-4" />
                    {shooting
                      ? "Shooting..."
                      : sendNow
                        ? "Shoot WhatsApp Campaign"
                        : "Schedule Campaign"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          {/* Right Live Mobile Preview (5 cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-6">
            <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
              <CardHeader className="bg-emerald-700 text-white py-3.5 px-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center font-bold text-xs">
                      WA
                    </div>
                    <div>
                      <p className="text-sm font-semibold">
                        {configSummary?.verifiedName || "Your Business"}
                      </p>
                      <p className="text-[11px] text-emerald-100">
                        Official WhatsApp Business Preview
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-white/20 text-white border-0 text-[10px]">
                    Live Mockup
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-4 bg-[#efeae2] min-h-[420px] flex flex-col justify-between">
                <div className="max-w-[92%] rounded-xl bg-white shadow-sm border border-slate-200/70 overflow-hidden">
                  {/* Media Preview */}
                  {activeHeaderType === "TEXT" && activeHeaderText && (
                    <div className="px-3.5 pt-3 font-bold text-sm text-slate-900">
                      {activeHeaderText}
                    </div>
                  )}

                  {activeHeaderType === "IMAGE" && (
                    <div className="bg-slate-100">
                      {headerMediaUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={headerMediaUrl}
                          alt="Campaign photo"
                          className="w-full max-h-52 object-cover"
                        />
                      ) : (
                        <div className="h-36 flex flex-col items-center justify-center text-slate-400 text-xs">
                          <ImageIcon className="h-7 w-7 mb-1" />
                          <span>Upload or paste Photo URL</span>
                        </div>
                      )}
                    </div>
                  )}

                  {activeHeaderType === "VIDEO" && (
                    <div className="bg-slate-900">
                      {headerMediaUrl ? (
                        <video
                          src={headerMediaUrl}
                          controls
                          className="w-full max-h-52"
                        />
                      ) : (
                        <div className="h-36 flex flex-col items-center justify-center text-slate-300 text-xs">
                          <Video className="h-7 w-7 mb-1" />
                          <span>Upload or paste Video (MP4)</span>
                        </div>
                      )}
                    </div>
                  )}

                  {activeHeaderType === "DOCUMENT" && (
                    <div className="m-2.5 rounded-lg border bg-slate-50 p-3 flex items-center gap-2.5 text-xs">
                      <FileText className="h-6 w-6 text-red-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold truncate text-slate-800">
                          {uploadedMediaName || "Brochure.pdf"}
                        </p>
                        <p className="text-slate-500">PDF Document Attachment</p>
                      </div>
                    </div>
                  )}

                  {/* Body + Footer */}
                  <div className="p-3.5 space-y-1.5">
                    <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {preview.renderedBody || "Write your message..."}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-400">
                        {activeFooter}
                      </span>
                      <span className="text-[10px] text-slate-400">11:32 PM ✓✓</span>
                    </div>
                  </div>

                  {/* Interactive Buttons Preview */}
                  {activeButtons.length > 0 && (
                    <div className="border-t divide-y">
                      {activeButtons.map((b, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-sky-600 bg-white hover:bg-slate-50"
                        >
                          {b.type === "URL" ? (
                            <ExternalLink className="h-3.5 w-3.5" />
                          ) : b.type === "PHONE_NUMBER" ? (
                            <Phone className="h-3.5 w-3.5" />
                          ) : (
                            <MousePointerClick className="h-3.5 w-3.5" />
                          )}
                          <span>{b.text || "Button"}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 text-center pt-4">
                  Customer clicks &amp; replies are automatically captured in{" "}
                  <strong>Interactions &amp; Leads</strong>.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: INTERACTIONS & LEAD GENERATION SYSTEM                      */}
      {/* ================================================================= */}
      {tab === "leads" && (
        <div className="space-y-6">
          {/* Funnel KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: "Targeted", val: funnel.targeted, color: "text-slate-900" },
              { label: "Sent", val: funnel.sent, color: "text-blue-700" },
              { label: "Delivered", val: funnel.delivered, color: "text-emerald-700" },
              { label: "Read", val: funnel.read, color: "text-teal-700" },
              { label: "Button Clicks", val: funnel.clicked, color: "text-violet-700" },
              { label: "Replied", val: funnel.replied, color: "text-indigo-700" },
              { label: "Leads Captured", val: stageCounts.total, color: "text-emerald-600" },
            ].map((k) => (
              <Card key={k.label} className="bg-white border-slate-200 shadow-sm">
                <CardContent className="p-4">
                  <p className="text-[11px] font-medium text-slate-500">{k.label}</p>
                  <p className={`text-2xl font-bold mt-1 ${k.color}`}>
                    {formatNumber(k.val)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Pipeline Summary + Simulator for Localhost Testing */}
          <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base text-slate-900 flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-emerald-600" />
                    Test Customer Interaction &amp; Lead Capture (Localhost)
                  </CardTitle>
                  <CardDescription>
                    Simulate a customer clicking &quot;Click Here&quot; or replying to a
                    campaign to see the Lead CRM update live.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <a href="/api/whatsapp/leads/export">
                    <Download className="h-3.5 w-3.5" />
                    Export Leads CSV
                  </a>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <Label className="text-xs">Campaign</Label>
                <select
                  value={simCampaignId}
                  onChange={(e) => setSimCampaignId(e.target.value)}
                  className="mt-1 w-full h-9 rounded-md border bg-white px-2 text-xs"
                >
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <Label className="text-xs">Customer Phone</Label>
                <Input
                  value={simPhone}
                  onChange={(e) => setSimPhone(e.target.value)}
                  className="mt-1 h-9 text-xs bg-white"
                />
              </div>
              <div className="md:col-span-2">
                <Label className="text-xs">Button Clicked</Label>
                <Input
                  value={simButton}
                  onChange={(e) => setSimButton(e.target.value)}
                  className="mt-1 h-9 text-xs bg-white"
                />
              </div>
              <div className="md:col-span-3">
                <Label className="text-xs">Or Customer Reply Text</Label>
                <Input
                  value={simReply}
                  onChange={(e) => setSimReply(e.target.value)}
                  className="mt-1 h-9 text-xs bg-white"
                />
              </div>
              <div className="md:col-span-2 flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleSimulateInteraction("BUTTON_CLICK")}
                  className="flex-1 text-xs"
                >
                  Click Btn
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleSimulateInteraction("REPLY")}
                  className="flex-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Reply
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Leads CRM Table */}
          <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base text-slate-900">
                  Lead Generation Pipeline
                </CardTitle>
                <CardDescription>
                  New: {stageCounts.newCount} · Interested: {stageCounts.interestedCount} ·
                  Qualified: {stageCounts.qualifiedCount} · Converted:{" "}
                  {stageCounts.convertedCount}
                </CardDescription>
              </div>
              <select
                value={leadStatusFilter}
                onChange={(e) => setLeadStatusFilter(e.target.value)}
                className="h-9 rounded-md border bg-white px-3 text-sm"
              >
                <option value="">All Lead Stages</option>
                <option value="NEW">NEW</option>
                <option value="INTERESTED">INTERESTED</option>
                <option value="QUALIFIED">QUALIFIED</option>
                <option value="CONVERTED">CONVERTED</option>
                <option value="OPTED_OUT">OPTED_OUT</option>
              </select>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-slate-500">
                      <th className="py-2 pr-4">Lead</th>
                      <th className="py-2 pr-4">Source Campaign</th>
                      <th className="py-2 pr-4">Interaction</th>
                      <th className="py-2 pr-4">Score</th>
                      <th className="py-2 pr-4">Stage</th>
                      <th className="py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.map((lead) => (
                      <tr key={lead.id} className="border-b last:border-0">
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold text-slate-900">{lead.name}</p>
                          <p className="text-xs text-slate-500">{lead.phone}</p>
                        </td>
                        <td className="py-2.5 pr-4 text-xs">
                          {lead.campaign?.name || "Direct"}
                        </td>
                        <td className="py-2.5 pr-4 text-xs">
                          {lead.buttonClicked && (
                            <Badge variant="secondary" className="mr-1 text-[10px]">
                              Btn: {lead.buttonClicked}
                            </Badge>
                          )}
                          <span className="text-slate-600">{lead.lastMessage}</span>
                        </td>
                        <td className="py-2.5 pr-4">
                          <Badge variant="success">{lead.score}</Badge>
                        </td>
                        <td className="py-2.5 pr-4">
                          <select
                            value={lead.status}
                            onChange={(e) =>
                              handleUpdateLead(lead.id, {
                                status: e.target.value as LeadRow["status"],
                              })
                            }
                            className="h-8 rounded border bg-white px-2 text-xs font-medium"
                          >
                            <option value="NEW">NEW</option>
                            <option value="INTERESTED">INTERESTED</option>
                            <option value="QUALIFIED">QUALIFIED</option>
                            <option value="CONVERTED">CONVERTED</option>
                            <option value="OPTED_OUT">OPTED_OUT</option>
                          </select>
                        </td>
                        <td className="py-2.5">
                          <Input
                            defaultValue={lead.notes || ""}
                            placeholder="Add follow-up note..."
                            className="h-8 text-xs bg-white min-w-[160px]"
                            onBlur={(e) => {
                              if (e.target.value !== (lead.notes || "")) {
                                handleUpdateLead(lead.id, { notes: e.target.value });
                              }
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                    {leads.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No leads captured yet. Shoot a campaign and test an interaction above!
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Shot Campaigns Table */}
          <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base text-slate-900">
                Shot Campaigns Report
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-slate-500">
                      <th className="py-2 pr-4">Campaign</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Sent</th>
                      <th className="py-2 pr-4">Delivered</th>
                      <th className="py-2 pr-4">Read</th>
                      <th className="py-2 pr-4">Clicks / Replies</th>
                      <th className="py-2 pr-4">Leads</th>
                      <th className="py-2">CSV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => {
                      const err = c.messageLogs?.[0]?.errorMessage;
                      return (
                        <tr key={c.id} className="border-b last:border-0">
                          <td className="py-2.5 pr-4">
                            <div className="font-medium">{c.name}</div>
                            {err && (
                              <p className="text-[11px] text-red-600 max-w-xs truncate" title={err}>
                                {err}
                              </p>
                            )}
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
                        <td className="py-2.5 pr-4">{c.sentCount}</td>
                        <td className="py-2.5 pr-4">{c.deliveredCount}</td>
                        <td className="py-2.5 pr-4">{c.readCount}</td>
                        <td className="py-2.5 pr-4">
                          {c.clickedCount} / {c.repliedCount}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-emerald-700">
                          {c.leadsCount}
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
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: TEMPLATES                                                  */}
      {/* ================================================================= */}
      {tab === "templates" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1 bg-white">
            <CardHeader>
              <CardTitle className="text-base">Save Reusable Template</CardTitle>
              <CardDescription>Optionally submit directly to Meta for approval</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateTemplate} className="space-y-3">
                <div>
                  <Label>Template Name (lowercase_underscore)</Label>
                  <Input
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="diwali_promo_2026"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Category</Label>
                    <select
                      value={tplCat}
                      onChange={(e) => setTplCat(e.target.value as typeof tplCat)}
                      className="w-full h-9 rounded-md border bg-white px-2 text-sm"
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
                <div>
                  <Label>Body Text</Label>
                  <Textarea
                    value={tplBody}
                    onChange={(e) => setTplBody(e.target.value)}
                    rows={4}
                    required
                  />
                </div>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitToMeta}
                    onChange={(e) => setSubmitToMeta(e.target.checked)}
                  />
                  <span>Submit to Meta WABA for approval</span>
                </label>
                <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
                  Create Template
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 bg-white">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Templates Library</CardTitle>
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
                        {t.headerType}
                      </Badge>
                    </div>
                    <Badge variant={t.status === "APPROVED" ? "success" : "warning"}>
                      {t.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">{t.bodyText}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: REPLY INBOX                                                */}
      {/* ================================================================= */}
      {tab === "inbox" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1 bg-white">
            <CardHeader>
              <CardTitle className="text-base">Customer Replies</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {threads.map((th) => (
                <button
                  key={th.phone}
                  onClick={() => setSelectedPhone(th.phone)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors ${
                    selectedPhone === th.phone
                      ? "border-emerald-600 bg-emerald-50"
                      : "hover:bg-slate-50"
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
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {th.messages[th.messages.length - 1]?.body}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 bg-white">
            <CardHeader>
              <CardTitle className="text-base">
                {activeThread ? activeThread.phone : "Select a conversation"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeThread ? (
                <>
                  <div className="space-y-2 max-h-80 overflow-y-auto p-3 rounded-lg border bg-[#efeae2]">
                    {activeThread.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[80%] rounded-lg p-2.5 text-sm shadow-sm ${
                          m.direction === "OUTBOUND"
                            ? "ml-auto bg-emerald-600 text-white"
                            : "bg-white text-slate-800"
                        }`}
                      >
                        <p>{m.body}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendInboxReply} className="flex gap-2">
                    <Input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        activeThread.optedOut
                          ? "Contact opted out"
                          : "Type your reply..."
                      }
                      disabled={activeThread.optedOut}
                    />
                    <Button
                      type="submit"
                      disabled={activeThread.optedOut}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      Send
                    </Button>
                  </form>
                </>
              ) : (
                <p className="text-sm text-slate-500">Select a thread on the left.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: CLOUD API SETTINGS                                         */}
      {/* ================================================================= */}
      {tab === "settings" && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="bg-white">
            <CardHeader>
              <CardTitle className="text-base">Meta WhatsApp Business Cloud API</CardTitle>
              <CardDescription>
                Connect your official Access Token, Phone Number ID, and WABA ID.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-3.5">
                <div>
                  <Label>System User Access Token</Label>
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
                    required
                  />
                </div>
                <div>
                  <Label>WABA ID</Label>
                  <Input
                    value={wabaId}
                    onChange={(e) => setWabaId(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label>Messaging Tier</Label>
                  <select
                    value={messagingTier}
                    onChange={(e) => setMessagingTier(e.target.value)}
                    className="w-full h-9 rounded-md border bg-white px-2 text-sm"
                  >
                    <option value="TIER_250">TIER_250 (250/day)</option>
                    <option value="TIER_1K">TIER_1K (1,000/day)</option>
                    <option value="TIER_10K">TIER_10K (10,000/day)</option>
                    <option value="TIER_100K">TIER_100K (100,000/day)</option>
                    <option value="UNLIMITED">UNLIMITED</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={skipRemoteVerify}
                    onChange={(e) => setSkipRemoteVerify(e.target.checked)}
                  />
                  <span>Skip live Meta ping (sandbox testing)</span>
                </label>
                <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                  Save Credentials
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="bg-white">
            <CardHeader>
              <CardTitle className="text-base">Webhook Setup for Real-Time Leads</CardTitle>
              <CardDescription>
                Receives delivery/read receipts, button clicks, replies, and STOP opt-outs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-lg border p-3 bg-slate-50">
                <p className="text-xs text-slate-500">Webhook Callback URL</p>
                <code className="text-xs font-mono break-all">
                  {typeof window !== "undefined"
                    ? `${window.location.origin}/api/webhooks/whatsapp`
                    : "/api/webhooks/whatsapp"}
                </code>
              </div>
              <p className="text-xs text-slate-600">
                Subscribe to the <code>messages</code> field in Meta App Dashboard.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

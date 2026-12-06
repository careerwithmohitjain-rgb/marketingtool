"use client";

import * as React from "react";
import {
  Plus,
  Upload,
  Search,
  Trash2,
  ShieldBan,
  Filter,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ContactRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  country: string | null;
  tags: string[];
  suppressed: boolean;
  suppressionReason: string | null;
  consents: Array<{
    channel: "EMAIL" | "WHATSAPP";
    consented: boolean;
    source: string;
    consentedAt: string;
    revokedAt: string | null;
  }>;
}

interface SegmentRow {
  id: string;
  name: string;
  description: string | null;
  channel: string;
  matchedTotal: number;
  emailEligibleCount: number;
  whatsappEligibleCount: number;
}

interface SuppressionRow {
  id: string;
  channel: string;
  value: string;
  reason: string;
  source: string | null;
  createdAt: string;
}

export default function ContactsPage() {
  const [tab, setTab] = React.useState<"contacts" | "import" | "segments" | "suppression">(
    "contacts"
  );
  const [contacts, setContacts] = React.useState<ContactRow[]>([]);
  const [segments, setSegments] = React.useState<SegmentRow[]>([]);
  const [suppressions, setSuppressions] = React.useState<SuppressionRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [channelFilter, setChannelFilter] = React.useState("");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  // Manual Add Contact state
  const [showAdd, setShowAdd] = React.useState(false);
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [city, setCity] = React.useState("");
  const [tags, setTags] = React.useState("");
  const [customFieldsInput, setCustomFieldsInput] = React.useState("");
  const [consentSource, setConsentSource] = React.useState("manual_verified_optin");
  const [consentEmail, setConsentEmail] = React.useState(true);
  const [consentWa, setConsentWa] = React.useState(true);

  // CSV/Excel Import Wizard state
  const [importFile, setImportFile] = React.useState<File | null>(null);
  const [importHeaders, setImportHeaders] = React.useState<string[]>([]);
  const [sampleRows, setSampleRows] = React.useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [importSource, setImportSource] = React.useState("csv_verified_optin");
  const [importEmailCh, setImportEmailCh] = React.useState(true);
  const [importWaCh, setImportWaCh] = React.useState(true);
  const [attestOptIn, setAttestOptIn] = React.useState(false);
  const [importResult, setImportResult] = React.useState<{
    importedCount: number;
    invalidCount: number;
    duplicateCount: number;
    invalidRows: Array<{ rowIndex: number; reason: string }>;
    duplicateRows: Array<{ rowIndex: number; identifier: string; reason: string }>;
  } | null>(null);

  // Segment state
  const [segName, setSegName] = React.useState("");
  const [segTags, setSegTags] = React.useState("");
  const [segCity, setSegCity] = React.useState("");
  const [segChannel, setSegChannel] = React.useState("ALL");

  // Suppression state
  const [supChannel, setSupChannel] = React.useState("EMAIL");
  const [supValue, setSupValue] = React.useState("");

  const loadAll = React.useCallback(async () => {
    const q = new URLSearchParams();
    if (search) q.set("search", search);
    if (channelFilter) q.set("channel", channelFilter);

    const [cRes, sRes, supRes] = await Promise.all([
      fetch(`/api/contacts?${q.toString()}`),
      fetch("/api/segments"),
      fetch("/api/suppressions"),
    ]);

    if (cRes.ok) {
      const cData = await cRes.json();
      setContacts(cData.contacts || []);
    }
    if (sRes.ok) {
      const sData = await sRes.json();
      setSegments(sData.segments || []);
    }
    if (supRes.ok) {
      const supData = await supRes.json();
      setSuppressions(supData.entries || []);
    }
  }, [search, channelFilter]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const channels: Array<"EMAIL" | "WHATSAPP"> = [];
    if (consentEmail && email.trim()) channels.push("EMAIL");
    if (consentWa && phone.trim()) channels.push("WHATSAPP");

    const customFields: Record<string, string> = {};
    for (const pair of customFieldsInput.split(",")) {
      const [k, v] = pair.split("=").map((s) => s.trim());
      if (k && v) customFields[k] = v;
    }

    const res = await fetch("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName,
        lastName,
        email: email || null,
        phone: phone || null,
        city: city || null,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        customFields,
        consent: {
          source: consentSource,
          channels,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to add contact" });
      return;
    }
    setFeedback({ type: "ok", msg: "Contact added with consent proof." });
    setShowAdd(false);
    setFirstName("");
    setLastName("");
    setEmail("");
    setPhone("");
    setCity("");
    setTags("");
    setCustomFieldsInput("");
    loadAll();
  }

  async function handlePreviewFile(file: File) {
    setImportFile(file);
    setImportResult(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mode", "preview");

    const res = await fetch("/api/contacts/import", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Could not read file" });
      return;
    }

    const headers: string[] = data.headers || [];
    setImportHeaders(headers);
    setSampleRows(data.sampleRows || []);

    // Smart auto-mapping
    const auto: Record<string, string> = {};
    for (const h of headers) {
      const l = h.toLowerCase();
      if (l.includes("first")) auto.firstName = h;
      else if (l.includes("last")) auto.lastName = h;
      else if (l.includes("email")) auto.email = h;
      else if (l.includes("phone") || l.includes("whatsapp") || l.includes("mobile"))
        auto.phone = h;
      else if (l.includes("city")) auto.city = h;
      else if (l.includes("tag")) auto.tags = h;
    }
    setMapping(auto);
  }

  async function handleCommitImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importFile) return;
    setFeedback(null);

    const channels: Array<"EMAIL" | "WHATSAPP"> = [];
    if (importEmailCh) channels.push("EMAIL");
    if (importWaCh) channels.push("WHATSAPP");

    const fd = new FormData();
    fd.append("file", importFile);
    fd.append("mode", "commit");
    fd.append("mapping", JSON.stringify(mapping));
    fd.append("consentSource", importSource);
    fd.append("consentChannels", JSON.stringify(channels));
    fd.append("attestOptIn", String(attestOptIn));

    const res = await fetch("/api/contacts/import", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Import failed" });
      return;
    }

    setImportResult(data);
    setFeedback({
      type: "ok",
      msg: `Imported ${data.importedCount} contacts (${data.duplicateCount} duplicates, ${data.invalidCount} invalid skipped).`,
    });
    loadAll();
  }

  async function handleCreateSegment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/segments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: segName,
        channel: segChannel,
        filterRules: {
          tags: segTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          city: segCity || undefined,
        },
      }),
    });
    if (res.ok) {
      setSegName("");
      setSegTags("");
      setSegCity("");
      loadAll();
    }
  }

  async function handleAddSuppression(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/suppressions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel: supChannel,
        value: supValue,
        reason: "MANUAL",
      }),
    });
    if (res.ok) {
      setSupValue("");
      loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Contacts, Consent & Segments</h1>
          <p className="text-sm text-muted-foreground">
            Every contact tracks channel-level consent proof. Global suppression is always enforced.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setTab("import")}>
            <Upload className="h-4 w-4" />
            Import CSV/Excel
          </Button>
          <Button onClick={() => setShowAdd((v) => !v)}>
            <Plus className="h-4 w-4" />
            Add Contact
          </Button>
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

      {/* Tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {[
          { id: "contacts", label: `Contacts (${contacts.length})` },
          { id: "import", label: "CSV / Excel Import" },
          { id: "segments", label: `Segments (${segments.length})` },
          { id: "suppression", label: `Suppression List (${suppressions.length})` },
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

      {/* Manual Add Contact Drawer */}
      {showAdd && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add Contact Manually (Consent Required)</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddContact} className="grid md:grid-cols-3 gap-4">
              <div>
                <Label>First Name</Label>
                <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </div>
              <div>
                <Label>Last Name</Label>
                <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </div>
              <div>
                <Label>City</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </div>
              <div>
                <Label>Phone (E.164)</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                />
              </div>
              <div>
                <Label>Tags (comma separated)</Label>
                <Input
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="vip, newsletter"
                />
              </div>
              <div>
                <Label>Custom Fields (key=value, ...)</Label>
                <Input
                  value={customFieldsInput}
                  onChange={(e) => setCustomFieldsInput(e.target.value)}
                  placeholder="plan=Pro, company=Acme"
                />
              </div>
              <div>
                <Label>Consent Source (Required)</Label>
                <Input
                  value={consentSource}
                  onChange={(e) => setConsentSource(e.target.value)}
                  required
                />
              </div>
              <div className="flex items-end gap-4 pb-2 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentEmail}
                    onChange={(e) => setConsentEmail(e.target.checked)}
                  />
                  <span>Email Consent</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentWa}
                    onChange={(e) => setConsentWa(e.target.checked)}
                  />
                  <span>WhatsApp Consent</span>
                </label>
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit">Save Contact</Button>
                <Button type="button" variant="ghost" onClick={() => setShowAdd(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* TAB 1: CONTACTS TABLE */}
      {tab === "contacts" && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, phone, city..."
                  className="pl-9"
                />
              </div>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="h-9 rounded-md border bg-background px-3 text-sm"
              >
                <option value="">All Consented Channels</option>
                <option value="EMAIL">Email Consented</option>
                <option value="WHATSAPP">WhatsApp Consented</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email / Phone</th>
                    <th className="py-2 pr-4">City</th>
                    <th className="py-2 pr-4">Tags</th>
                    <th className="py-2 pr-4">Recorded Consent</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-4 font-medium">
                        {`${c.firstName} ${c.lastName}`.trim() || "—"}
                        {c.suppressed && (
                          <Badge variant="destructive" className="ml-2 text-[10px]">
                            SUPPRESSED ({c.suppressionReason})
                          </Badge>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        <div>{c.email || "—"}</div>
                        <div className="text-muted-foreground">{c.phone || "—"}</div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{c.city || "—"}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {c.tags.map((t) => (
                            <Badge key={t} variant="secondary" className="text-[10px]">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {c.consents
                            .filter((con) => con.consented && !con.revokedAt)
                            .map((con) => (
                              <Badge
                                key={con.channel}
                                variant="success"
                                className="text-[10px]"
                                title={`Source: ${con.source} at ${con.consentedAt}`}
                              >
                                {con.channel} ({con.source})
                              </Badge>
                            ))}
                        </div>
                      </td>
                      <td className="py-2.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            await fetch(`/api/contacts/${c.id}`, { method: "DELETE" });
                            loadAll();
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {contacts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted-foreground">
                        No contacts found. Add one manually or import a CSV/Excel file.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 2: CSV / EXCEL IMPORT */}
      {tab === "import" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">CSV / Excel Contact Import Wizard</CardTitle>
            <CardDescription>
              Map columns, detect duplicates/invalid records, and record opt-in consent metadata.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <Label>1. Upload .CSV or .XLSX file</Label>
              <Input
                type="file"
                accept=".csv,.xlsx"
                className="mt-1.5"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePreviewFile(f);
                }}
              />
            </div>

            {importHeaders.length > 0 && (
              <form onSubmit={handleCommitImport} className="space-y-6">
                <div>
                  <h3 className="text-sm font-semibold mb-3">2. Column Mapping</h3>
                  <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { key: "firstName", label: "First Name" },
                      { key: "lastName", label: "Last Name" },
                      { key: "email", label: "Email" },
                      { key: "phone", label: "Phone / WhatsApp" },
                      { key: "city", label: "City" },
                      { key: "tags", label: "Tags" },
                      { key: "consentSource", label: "Consent Source Column (opt)" },
                      { key: "consentTimestamp", label: "Consent Timestamp Column (opt)" },
                    ].map((field) => (
                      <div key={field.key}>
                        <Label className="text-xs">{field.label}</Label>
                        <select
                          value={mapping[field.key] || ""}
                          onChange={(e) =>
                            setMapping((prev) => ({
                              ...prev,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="mt-1 w-full h-9 rounded-md border bg-background px-2 text-sm"
                        >
                          <option value="">-- Skip --</option>
                          {importHeaders.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {sampleRows.length > 0 && (
                  <div className="rounded-lg border p-3 bg-muted/30 overflow-x-auto">
                    <p className="text-xs font-medium mb-2">Sample Rows Preview</p>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-left">
                          {importHeaders.map((h) => (
                            <th key={h} className="py-1 pr-3">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sampleRows.map((r, i) => (
                          <tr key={i} className="border-b last:border-0">
                            {importHeaders.map((h) => (
                              <td key={h} className="py-1 pr-3 text-muted-foreground">
                                {r[h]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <Label>Default Consent Source</Label>
                    <Input
                      value={importSource}
                      onChange={(e) => setImportSource(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex items-end gap-4 pb-2 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={importEmailCh}
                        onChange={(e) => setImportEmailCh(e.target.checked)}
                      />
                      <span>Record Email Consent</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={importWaCh}
                        onChange={(e) => setImportWaCh(e.target.checked)}
                      />
                      <span>Record WhatsApp Consent</span>
                    </label>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attestOptIn}
                    onChange={(e) => setAttestOptIn(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I confirm these contacts explicitly opted in to receive communications
                    from our brand and were NOT purchased, rented, or scraped (Acceptable
                    Use Policy).
                  </span>
                </label>

                <Button type="submit">Run Import & Validate Contacts</Button>
              </form>
            )}

            {importResult && (
              <div className="rounded-lg border p-4 space-y-2 text-sm">
                <p className="font-semibold">
                  Imported: {importResult.importedCount} · Duplicates Skipped:{" "}
                  {importResult.duplicateCount} · Invalid Skipped:{" "}
                  {importResult.invalidCount}
                </p>
                {importResult.invalidRows.slice(0, 5).map((r, i) => (
                  <p key={i} className="text-xs text-destructive">
                    Row {r.rowIndex}: {r.reason}
                  </p>
                ))}
                {importResult.duplicateRows.slice(0, 5).map((r, i) => (
                  <p key={i} className="text-xs text-muted-foreground">
                    Row {r.rowIndex} ({r.identifier}): {r.reason}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: SEGMENTS */}
      {tab === "segments" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base">Create Segment</CardTitle>
              <CardDescription>Filter contacts by tags, city & channel</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSegment} className="space-y-3">
                <div>
                  <Label>Segment Name</Label>
                  <Input
                    value={segName}
                    onChange={(e) => setSegName(e.target.value)}
                    placeholder="Mumbai VIPs"
                    required
                  />
                </div>
                <div>
                  <Label>Tags (comma separated)</Label>
                  <Input
                    value={segTags}
                    onChange={(e) => setSegTags(e.target.value)}
                    placeholder="vip, early-bird"
                  />
                </div>
                <div>
                  <Label>City Filter (optional)</Label>
                  <Input
                    value={segCity}
                    onChange={(e) => setSegCity(e.target.value)}
                    placeholder="Mumbai"
                  />
                </div>
                <div>
                  <Label>Target Channel</Label>
                  <select
                    value={segChannel}
                    onChange={(e) => setSegChannel(e.target.value)}
                    className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="ALL">All Channels</option>
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="EMAIL">Email</option>
                  </select>
                </div>
                <Button type="submit" className="w-full">
                  <Filter className="h-4 w-4" />
                  Save Segment
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Saved Segments</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {segments.map((seg) => (
                <div
                  key={seg.id}
                  className="flex items-center justify-between rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium text-sm">{seg.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Matched: {seg.matchedTotal} · Email Eligible: {seg.emailEligibleCount} ·
                      WhatsApp Eligible: {seg.whatsappEligibleCount}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={async () => {
                      await fetch(`/api/segments?id=${seg.id}`, { method: "DELETE" });
                      loadAll();
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: SUPPRESSION LIST */}
      {tab === "suppression" && (
        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base">Add Suppression Entry</CardTitle>
              <CardDescription>
                Always enforced before queueing and inside workers
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddSuppression} className="space-y-3">
                <div>
                  <Label>Channel</Label>
                  <select
                    value={supChannel}
                    onChange={(e) => setSupChannel(e.target.value)}
                    className="w-full h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="EMAIL">EMAIL</option>
                    <option value="WHATSAPP">WHATSAPP</option>
                    <option value="ALL">ALL</option>
                  </select>
                </div>
                <div>
                  <Label>Email or Phone</Label>
                  <Input
                    value={supValue}
                    onChange={(e) => setSupValue(e.target.value)}
                    placeholder="user@example.com or +919876543210"
                    required
                  />
                </div>
                <Button type="submit" variant="destructive" className="w-full">
                  <ShieldBan className="h-4 w-4" />
                  Suppress Contact
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Global Opt-Out & Suppression List</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {suppressions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{s.value}</p>
                    <p className="text-xs text-muted-foreground">
                      Channel: {s.channel} · Reason: {s.reason}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await fetch(`/api/suppressions?id=${s.id}`, { method: "DELETE" });
                      loadAll();
                    }}
                  >
                    Remove
                  </Button>
                </div>
              ))}
              {suppressions.length === 0 && (
                <p className="text-sm text-muted-foreground">No suppressed addresses yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

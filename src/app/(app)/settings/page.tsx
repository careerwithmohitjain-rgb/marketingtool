"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Users, Building2, Plus, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface MemberRow {
  id: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  user: { id: string; name: string; email: string };
}

export default function SettingsPage() {
  const router = useRouter();
  const [wsName, setWsName] = React.useState("");
  const [brandName, setBrandName] = React.useState("");
  const [physicalAddress, setPhysicalAddress] = React.useState("");
  const [websiteUrl, setWebsiteUrl] = React.useState("");
  const [role, setRole] = React.useState<string>("MEMBER");
  const [members, setMembers] = React.useState<MemberRow[]>([]);

  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteName, setInviteName] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"ADMIN" | "MEMBER">("MEMBER");
  const [newWsName, setNewWsName] = React.useState("");
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  const loadSettings = React.useCallback(async () => {
    const [wRes, mRes] = await Promise.all([
      fetch("/api/workspaces"),
      fetch("/api/workspaces/members"),
    ]);
    if (wRes.ok) {
      const wd = await wRes.json();
      setWsName(wd.activeWorkspace.name || "");
      setBrandName(wd.activeWorkspace.brandName || "");
      setPhysicalAddress(wd.activeWorkspace.physicalAddress || "");
      setWebsiteUrl(wd.activeWorkspace.websiteUrl || "");
      setRole(wd.role);
    }
    if (mRes.ok) {
      setMembers((await mRes.json()).members || []);
    }
  }, []);

  React.useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function handleSaveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/workspaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: wsName,
        brandName,
        physicalAddress,
        websiteUrl,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Update failed" });
      return;
    }
    setFeedback({ type: "ok", msg: "Workspace settings updated." });
    router.refresh();
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/workspaces/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: inviteEmail,
        name: inviteName,
        role: inviteRole,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Failed to add member" });
      return;
    }
    setInviteEmail("");
    setInviteName("");
    setFeedback({ type: "ok", msg: "Team member added to workspace." });
    loadSettings();
  }

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newWsName }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Could not create workspace" });
      return;
    }
    setNewWsName("");
    setFeedback({ type: "ok", msg: `Switched to new workspace "${data.workspace.name}".` });
    loadSettings();
    router.refresh();
  }

  const canManage = role === "OWNER" || role === "ADMIN";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Workspace & Team Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your brand identity, mandatory email compliance address, and team roles
          (Owner, Admin, Member).
        </p>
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

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Workspace Profile & Compliance Address
            </CardTitle>
            <CardDescription>
              Physical address is required on every marketing email footer
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveWorkspace} className="space-y-3">
              <div>
                <Label>Workspace Name</Label>
                <Input
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  disabled={!canManage}
                />
              </div>
              <div>
                <Label>Brand Display Name</Label>
                <Input
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  disabled={!canManage}
                />
              </div>
              <div>
                <Label>Physical Business Address</Label>
                <Input
                  value={physicalAddress}
                  onChange={(e) => setPhysicalAddress(e.target.value)}
                  disabled={!canManage}
                  required
                />
              </div>
              <div>
                <Label>Website URL</Label>
                <Input
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://yourbrand.com"
                  disabled={!canManage}
                />
              </div>
              {canManage && <Button type="submit">Save Workspace Settings</Button>}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create Additional Workspace</CardTitle>
            <CardDescription>
              Manage separate brands or client accounts from one login
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateWorkspace} className="flex gap-2">
              <Input
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="Client Brand Workspace"
                required
              />
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Create
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Team Members */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-4 w-4" />
            Team Members & Roles
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManage && (
            <form onSubmit={handleInviteMember} className="grid sm:grid-cols-4 gap-3">
              <Input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                required
              />
              <Input
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Teammate Name"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as "ADMIN" | "MEMBER")}
                className="h-9 rounded-md border bg-background px-2 text-sm"
              >
                <option value="MEMBER">MEMBER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <Button type="submit">Add Member</Button>
            </form>
          )}

          <div className="space-y-2">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-lg border p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{m.user.name}</p>
                  <p className="text-xs text-muted-foreground">{m.user.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={m.role === "OWNER" ? "default" : "secondary"}>
                    {m.role}
                  </Badge>
                  {canManage && m.role !== "OWNER" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        await fetch(`/api/workspaces/members?memberId=${m.id}`, {
                          method: "DELETE",
                        });
                        loadSettings();
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

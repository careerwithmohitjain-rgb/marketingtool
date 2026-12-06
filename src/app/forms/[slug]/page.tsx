"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface FormConfig {
  id: string;
  name: string;
  slug: string;
  heading: string;
  description: string | null;
  channels: string[];
  fields: string[];
  consentText: string;
  primaryColor: string;
  workspace: { name: string; brandName: string | null };
}

export default function PublicOptInFormPage() {
  const params = useParams<{ slug: string }>();
  const [form, setForm] = React.useState<FormConfig | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [city, setCity] = React.useState("");
  const [channels, setChannels] = React.useState<string[]>(["EMAIL"]);
  const [consentAccepted, setConsentAccepted] = React.useState(false);

  React.useEffect(() => {
    fetch(`/api/opt-in-forms/submit/${params.slug}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.form) {
          setForm(data.form);
          setChannels(data.form.channels || ["EMAIL"]);
        } else {
          setError(data.error || "Form not found");
        }
      })
      .catch(() => setError("Failed to load form"))
      .finally(() => setLoading(false));
  }, [params.slug]);

  function toggleChannel(ch: string) {
    setChannels((prev) =>
      prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!consentAccepted) {
      setError("Please confirm opt-in consent before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/opt-in-forms/submit/${params.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          email: email || null,
          phone: phone || null,
          city: city || null,
          channels,
          consentAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Submission failed");
        return;
      }
      setSubmitted(true);
      if (data.redirectUrl) {
        window.location.href = data.redirectUrl;
      }
    } catch {
      setError("Network error while submitting");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 text-sm text-muted-foreground">
        Loading form...
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-6 text-center">
          <p className="font-medium text-destructive">{error || "Form unavailable"}</p>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-muted/30">
        <Card className="max-w-md w-full text-center p-8 space-y-3">
          <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
          <h2 className="text-xl font-bold">You&apos;re subscribed!</h2>
          <p className="text-sm text-muted-foreground">
            Your consent has been recorded for {form.workspace.brandName || form.workspace.name}.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-muted/30">
      <Card className="max-w-md w-full">
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {form.workspace.brandName || form.workspace.name}
          </p>
          <CardTitle className="text-xl">{form.heading}</CardTitle>
          {form.description && <CardDescription>{form.description}</CardDescription>}
        </CardHeader>
        <CardContent>
          {error && (
            <div className="mb-4 rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>First Name</Label>
                <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </div>
              <div>
                <Label>Last Name</Label>
                <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </div>
            </div>

            {form.channels.includes("EMAIL") && (
              <div>
                <Label>Email Address</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            )}

            {form.channels.includes("WHATSAPP") && (
              <div>
                <Label>WhatsApp Number (with country code)</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                />
              </div>
            )}

            {form.fields.includes("city") && (
              <div>
                <Label>City</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Preferred Channels</Label>
              <div className="flex gap-4 text-sm">
                {form.channels.map((ch) => (
                  <label key={ch} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={channels.includes(ch)}
                      onChange={() => toggleChannel(ch)}
                    />
                    <span>{ch}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5"
              />
              <span>{form.consentText}</span>
            </label>

            <Button
              type="submit"
              className="w-full"
              style={{ backgroundColor: form.primaryColor || undefined }}
              disabled={submitting}
            >
              {submitting ? "Submitting..." : "Subscribe"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

import Link from "next/link";
import { APP_CONFIG } from "@/lib/config";
import { Button } from "@/components/ui/button";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b pb-4">
          <h1 className="text-3xl font-bold">Privacy Policy</h1>
          <Button variant="outline" size="sm" asChild>
            <Link href="/">Back Home</Link>
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          Effective Date: December 2026 &middot; {APP_CONFIG.appName}
        </p>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">1. Data We Process</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            We store workspace user credentials, contact profiles, channel-specific
            consent proof (source, timestamp, IP address when captured via forms), global
            suppression entries, and campaign delivery telemetry on behalf of our
            customers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">2. Consent & Opt-Out Rights</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Subscribers can withdraw consent at any time via one-click email unsubscribe
            links or by replying STOP on WhatsApp. Once suppressed, contacts are blocked
            from receiving future campaigns across all queues and workers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">3. Security & Auditability</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Passwords are salted and hashed with bcrypt, session tokens are HMAC-signed,
            and every campaign launch and suppression action is logged with user and
            timestamp attribution.
          </p>
        </section>
      </div>
    </div>
  );
}

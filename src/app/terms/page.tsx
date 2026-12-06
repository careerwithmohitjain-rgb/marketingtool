import Link from "next/link";
import { APP_CONFIG } from "@/lib/config";
import { Button } from "@/components/ui/button";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-background py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b pb-4">
          <h1 className="text-3xl font-bold">Terms of Use & Acceptable Use Policy</h1>
          <Button variant="outline" size="sm" asChild>
            <Link href="/">Back Home</Link>
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          Effective Date: December 2026 &middot; {APP_CONFIG.appName}
        </p>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">1. Strict Opt-In & Anti-Spam Rule</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            You may only send WhatsApp or Email campaigns to contacts who have provided
            explicit, verifiable opt-in consent (recording consent source, timestamp, and
            channel). Uploading, importing, or messaging purchased, rented, third-party,
            or scraped contact lists is strictly prohibited and will result in immediate
            workspace suspension.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">2. WhatsApp Business Cloud API Compliance</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            All WhatsApp campaigns must use Meta-approved templates through the official
            WhatsApp Business Cloud API. Unofficial automation, QR-session scraping, or
            bypassing Meta rate limits is forbidden. Inbound opt-out keywords such as
            &quot;STOP&quot; are honored immediately and automatically added to the
            workspace suppression list.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">3. Email Compliance (CAN-SPAM / GDPR)</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Every marketing email must include an accurate sender identity, your valid
            physical business address, and a working one-click unsubscribe link
            (List-Unsubscribe). Bounces and spam complaints are automatically suppressed.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">4. Daily Sending Limits & Reputation Guardrails</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            New accounts are subject to daily sending caps to protect sender reputation
            and warm up domain/WABA standing. Every campaign launch is permanently
            recorded in your workspace audit log.
          </p>
        </section>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CreditCard, CheckCircle2, AlertCircle, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/utils";

interface BillingData {
  creditBalance: number;
  pricing: { whatsappCreditCost: number; emailCreditCost: number };
  packs: Array<{
    id: string;
    name: string;
    credits: number;
    priceInr: number;
    priceUsd: number;
    description: string;
    popular?: boolean;
  }>;
  razorpayConfigured: boolean;
  transactions: Array<{
    id: string;
    amount: number;
    balanceAfter: number;
    type: string;
    description: string;
    razorpayPaymentId: string | null;
    createdAt: string;
  }>;
}

export default function BillingPage() {
  const router = useRouter();
  const [data, setData] = React.useState<BillingData | null>(null);
  const [busyPack, setBusyPack] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  const loadBilling = React.useCallback(async () => {
    const res = await fetch("/api/billing");
    if (res.ok) setData(await res.json());
  }, []);

  React.useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  async function handleBuyPack(packId: string) {
    setBusyPack(packId);
    setFeedback(null);
    try {
      const orderRes = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok) {
        setFeedback({ type: "err", msg: order.error || "Order creation failed" });
        return;
      }

      if (order.mode === "placeholder") {
        // Placeholder Razorpay test checkout verification
        const verifyRes = await fetch("/api/billing/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            packId,
            razorpayOrderId: order.orderId,
            simulatePlaceholder: true,
          }),
        });
        const verify = await verifyRes.json();
        if (!verifyRes.ok) {
          setFeedback({ type: "err", msg: verify.error || "Credit top-up failed" });
          return;
        }
        setFeedback({
          type: "ok",
          msg: `Razorpay placeholder checkout succeeded! New balance: ${formatNumber(
            verify.creditBalance
          )} credits.`,
        });
        loadBilling();
        router.refresh();
      } else {
        setFeedback({
          type: "ok",
          msg: `Razorpay Order ${order.orderId} created (${order.amount / 100} ${order.currency}). Complete checkout via Razorpay Checkout JS SDK.`,
        });
      }
    } finally {
      setBusyPack(null);
    }
  }

  if (!data) {
    return <p className="text-sm text-muted-foreground">Loading billing...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Billing & Message Credits</h1>
          <p className="text-sm text-muted-foreground">
            Razorpay-ready credit wallet · {data.pricing.whatsappCreditCost} credits /
            WhatsApp message · {data.pricing.emailCreditCost} credit / Email
          </p>
        </div>
        <Card className="px-4 py-2.5 flex items-center gap-3">
          <Zap className="h-5 w-5 text-primary" />
          <div>
            <p className="text-xs text-muted-foreground">Current Balance</p>
            <p className="text-lg font-bold">{formatNumber(data.creditBalance)} credits</p>
          </div>
        </Card>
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

      {!data.razorpayConfigured && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-xs text-muted-foreground">
          Razorpay is running in <strong>Placeholder Mode</strong> (set{" "}
          <code>RAZORPAY_KEY_ID</code> &amp; <code>RAZORPAY_KEY_SECRET</code> in{" "}
          <code>.env</code> for live payments). Clicking &quot;Purchase Pack&quot; simulates a
          verified top-up.
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        {data.packs.map((pack) => (
          <Card key={pack.id} className={pack.popular ? "border-primary shadow-sm" : undefined}>
            <CardHeader>
              {pack.popular && <Badge className="w-fit mb-1">Most Popular</Badge>}
              <CardTitle>{pack.name}</CardTitle>
              <CardDescription>{pack.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <span className="text-3xl font-bold">₹{pack.priceInr.toLocaleString()}</span>
                <span className="text-xs text-muted-foreground ml-2">
                  (${pack.priceUsd} USD)
                </span>
              </div>
              <p className="text-sm font-semibold text-primary">
                +{formatNumber(pack.credits)} Credits
              </p>
              <Button
                className="w-full"
                onClick={() => handleBuyPack(pack.id)}
                disabled={busyPack === pack.id}
              >
                <CreditCard className="h-4 w-4" />
                {busyPack === pack.id ? "Processing..." : "Purchase via Razorpay"}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Credit Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Description</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2">Balance After</th>
                </tr>
              </thead>
              <tbody>
                {data.transactions.map((tx) => (
                  <tr key={tx.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 text-xs text-muted-foreground">
                      {new Date(tx.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 pr-4">
                      <Badge variant="outline" className="text-[10px]">
                        {tx.type}
                      </Badge>
                    </td>
                    <td className="py-2 pr-4">{tx.description}</td>
                    <td
                      className={`py-2 pr-4 font-semibold ${
                        tx.amount >= 0 ? "text-emerald-600" : "text-amber-600"
                      }`}
                    >
                      {tx.amount >= 0 ? `+${formatNumber(tx.amount)}` : formatNumber(tx.amount)}
                    </td>
                    <td className="py-2">{formatNumber(tx.balanceAfter)}</td>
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

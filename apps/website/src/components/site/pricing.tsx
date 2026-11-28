"use client";

import * as React from "react";
import { Check } from "lucide-react";
import {
  arsFromUsd,
  formatArs,
  getModeServerSnapshot,
  getModeSnapshot,
  getRateServerSnapshot,
  getRateSnapshot,
  PLANS,
  setMode,
  subscribeMode,
  subscribeRate,
  ARS_RATE_NAME,
  type PricingMode,
} from "@/lib/pricing";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface Tier {
  name: string;
  monthly: string;
  per?: string;
  tagline: string;
  features: string[];
  cta: string;
  mailto: string;
  soon?: boolean;
  featured?: boolean;
  /** Mercado Pago payment link (Argentina mode). Empty while not created. */
  mpLink?: string;
  /** Numeric USD value used to derive the ARS placeholder. */
  usdValue?: number;
}

const TIERS: Tier[] = [
  {
    name: "Free",
    monthly: "$0",
    tagline: "Enough to see if it fits your day.",
    features: [
      "Full dictation and transcription",
      "7-day transcript history",
      "100% offline",
    ],
    cta: "Download free",
    mailto: "#download",
    soon: true,
  },
  {
    name: "Early Adopter",
    monthly: PLANS.earlyAdopter.usd,
    per: PLANS.earlyAdopter.per,
    usdValue: 5.99,
    mpLink: PLANS.earlyAdopter.mpLink,
    tagline: "Lock in the lowest price. Shape what comes next.",
    features: [
      "Unlimited dictation and transcription",
      "Unlimited transcript history",
      "AI meeting summaries",
      "AI action items",
      "Watermark-free export",
      "Price locked in forever",
    ],
    cta: "Join the 150",
    mailto:
      "mailto:hello@talkitdown.dev?subject=Early%20Adopter",
    featured: true,
  },
  {
    name: "Pro",
    monthly: PLANS.pro.usd,
    per: PLANS.pro.per,
    usdValue: 7.99,
    mpLink: PLANS.pro.mpLink,
    tagline: "For anyone who talks more than they type.",
    features: [
      "Unlimited dictation and transcription",
      "Unlimited transcript history",
      "AI meeting summaries",
      "AI action items",
      "Watermark-free export",
    ],
    cta: "Get Pro",
    mailto: "mailto:hello@talkitdown.dev?subject=Pro",
    soon: true,
  },
  {
    name: "Teams",
    monthly: PLANS.teams.usd,
    per: PLANS.teams.per,
    usdValue: 10,
    mpLink: PLANS.teams.mpLink,
    tagline: "For teams that live in meetings.",
    features: [
      "Everything in Pro, per seat",
      "AI meeting summaries",
      "Centralized billing, per-seat privacy",
      "Priority support",
    ],
    cta: "Contact us",
    mailto: "mailto:hello@talkitdown.dev?subject=Teams",
    soon: true,
  },
  {
    name: "Enterprise",
    monthly: "Contact us",
    tagline: "For companies that need it locked down.",
    features: [
      "SSO and admin controls",
      "Custom deployment",
      "Dedicated support",
    ],
    cta: "Talk to us",
    mailto: "mailto:hello@talkitdown.dev?subject=Enterprise",
    soon: true,
  },
];

function tierPrice(tier: Tier, mode: PricingMode, rate: number | null): string {
  if (mode === "ars") {
    if (!tier.usdValue) return tier.monthly;
    return rate ? formatArs(arsFromUsd(tier.usdValue, rate)) : "$ —";
  }
  return tier.monthly;
}

function TierCard({
  tier,
  mode,
  rate,
}: {
  tier: Tier;
  mode: PricingMode;
  rate: number | null;
}) {
  const ars = mode === "ars";
  const href =
    ars && tier.usdValue
      ? tier.mpLink ?? `${tier.mailto}&body=Quiero%20el%20plan%20${tier.name}%20(pago%20por%20Mercado%20Pago)`
      : tier.mailto;

  return (
    <div
      className={cn(
        "flex flex-col border-border bg-card transition-colors hover:border-foreground/30 border",
        tier.featured && "border-foreground"
      )}
    >
      <div className="p-6 pb-0">
        <div className="flex items-start justify-between gap-2">
          <h3 className="t-title min-w-0 flex-1 text-xs text-foreground">
            {tier.name}
          </h3>
          {tier.featured && (
            <span className="t-label shrink-0 bg-primary px-1.5 py-0.5 text-primary-foreground">
              Best value
            </span>
          )}
          {tier.soon && (
            <span className="t-label shrink-0 border border-border px-1.5 py-0.5 text-muted-foreground">
              Soon
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-col">
          <span
            className={`font-mono tabular-nums text-foreground ${
              tier.per ? "text-3xl xl:text-4xl" : "text-2xl"
            }`}
          >
            {tierPrice(tier, mode, rate)}
          </span>
          {tier.per && (
            <span className="t-meta mt-1 text-muted-foreground">
              {tier.per}
            </span>
          )}
          {ars && tier.usdValue && (
            <span className="t-meta mt-2 text-primary">
              {rate ? "Mercado Pago · en pesos" : "Actualizando cotización…"}
            </span>
          )}
        </div>
        <p className="t-body mt-2 text-sm text-muted-foreground">
          {tier.tagline}
        </p>
      </div>
      <div className="flex-1 p-6">
        <ul className="space-y-2.5">
          {tier.features.map((feature) => (
            <li
              key={feature}
              className="flex items-start gap-2 text-sm text-muted-foreground"
            >
              <Check className="mt-0.5 size-4 shrink-0 text-primary" />
              {feature}
            </li>
          ))}
        </ul>
      </div>
      <div className="p-6 pt-0">
        {tier.soon ? (
          <span className="t-label inline-flex h-10 w-full items-center justify-center border border-border text-muted-foreground">
            {tier.cta}
          </span>
        ) : (
          <a
            href={href}
            className="t-label inline-flex h-10 w-full items-center justify-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {ars && tier.usdValue && rate ? "Pagar con Mercado Pago" : tier.cta}
          </a>
        )}
      </div>
    </div>
  );
}

export function Pricing() {
  const [yearly, setYearly] = React.useState(false);
  const mode = React.useSyncExternalStore(
    subscribeMode,
    getModeSnapshot,
    getModeServerSnapshot
  );
  const rate = React.useSyncExternalStore(
    subscribeRate,
    getRateSnapshot,
    getRateServerSnapshot
  );

  const changeMode = (next: PricingMode) => setMode(next);

  const ars = mode === "ars";

  return (
    <section
      id="pricing"
      className="scroll-mt-20 border-b border-border bg-card py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex flex-wrap items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Pricing ]</p>
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => changeMode("usd")}
                className={cn(
                  "t-label border px-2.5 py-1 transition-colors",
                  !ars
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                USD
              </button>
              <button
                type="button"
                onClick={() => changeMode("ars")}
                className={cn(
                  "t-label border px-2.5 py-1 transition-colors",
                  ars
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                ARS
              </button>
            </div>
            <div className="flex items-center gap-3">
              <Label
                htmlFor="billing-toggle"
                className={cn(
                  "t-label",
                  !yearly ? "text-foreground" : "text-muted-foreground"
                )}
              >
                Monthly
              </Label>
              <Switch
                id="billing-toggle"
                checked={yearly}
                onCheckedChange={setYearly}
              />
              <Label
                htmlFor="billing-toggle"
                className={cn(
                  "t-label",
                  yearly ? "text-foreground" : "text-muted-foreground"
                )}
              >
                Yearly
              </Label>
            </div>
          </div>
        </div>

        <h2 className="t-display mb-6 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          Start free. Upgrade when the voice outgrows the keyboard.
        </h2>
        <p className="t-meta mb-10 text-muted-foreground">
          {ars
            ? rate
              ? `Precios en pesos · cotización dólar ${ARS_RATE_NAME} de hoy · Pagás con Mercado Pago`
              : "Precios en pesos · cotizándose…"
            : yearly
              ? "Yearly billing pays the same monthly rate in one annual payment."
              : "Prices in USD, billed monthly."}
        </p>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
          {TIERS.map((tier) => (
            <TierCard key={tier.name} tier={tier} mode={mode} rate={rate} />
          ))}
        </div>

        <div className="mt-10 flex flex-col items-center gap-3 text-center">
          <Separator className="mb-2" />
          <p className="t-meta text-muted-foreground">
            {ars
              ? "Sin dato personal en el pago · Todo el producto sigue 100% offline"
              : "No credit card required to start."}
          </p>
          <p className="t-body text-sm text-muted-foreground">
            <span className="font-mono text-primary">150 of 150</span> Early
            Adopter slots left — lock in the lowest price forever and shape the
            product directly.
          </p>
        </div>
      </div>
    </section>
  );
}

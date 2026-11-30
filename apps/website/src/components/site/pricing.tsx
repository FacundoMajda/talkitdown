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
  type PricingMode,
} from "@/lib/pricing";
import { useCopy, useLocale } from "@/lib/i18n";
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
  mpLink?: string;
  usdValue?: number;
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
  const copy = useCopy();
  const ars = mode === "ars";
  const price =
    ars && tier.usdValue
      ? rate
        ? formatArs(arsFromUsd(tier.usdValue, rate))
        : "$ —"
      : tier.monthly;

  const href =
    ars && tier.usdValue
      ? tier.mpLink ??
        `${tier.mailto}&body=Quiero%20el%20plan%20${encodeURIComponent(tier.name)}%20(pago%20por%20Mercado%20Pago)`
      : tier.mailto;

  return (
    <div
      className={cn(
        "flex flex-col border border-border bg-card transition-colors hover:border-foreground/30",
        tier.featured && "border-foreground"
      )}
    >
      <div className="p-5 pb-0">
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
        <div className="mt-4 flex min-w-0 flex-col">
          <span
            className={cn(
              "font-mono tabular-nums text-foreground",
              tier.per ? "text-2xl xl:text-3xl" : "text-xl",
              !tier.per && "break-words"
            )}
          >
            {price}
          </span>
          {tier.per && (
            <span className="t-meta mt-1 text-muted-foreground">
              {tier.per}
            </span>
          )}
          {ars && tier.usdValue && (
            <span className="t-meta mt-2 text-primary">
              {rate ? copy.pricing.mpTag : copy.pricing.mpPending}
            </span>
          )}
        </div>
        <p className="t-body mt-2 text-sm text-muted-foreground">
          {tier.tagline}
        </p>
      </div>
      <div className="flex-1 p-5">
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
      <div className="p-5 pt-0">
        {tier.soon ? (
          <span className="t-label inline-flex h-10 w-full items-center justify-center border border-border text-muted-foreground">
            {tier.cta}
          </span>
        ) : (
          <a
            href={href}
            className="t-label inline-flex h-10 w-full items-center justify-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {ars && tier.usdValue && rate ? copy.pricing.mpCta : tier.cta}
          </a>
        )}
      </div>
    </div>
  );
}

export function Pricing() {
  const copy = useCopy();
  const locale = useLocale();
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

  const t = copy.pricing.tiers;
  const TIERS: Tier[] = [
    {
      name: t.free.name,
      monthly: "$0",
      tagline: t.free.tagline,
      features: t.free.features,
      cta: t.free.cta,
      mailto: "https://github.com/FacundoMajda/talkitdown/releases",
      soon: true,
    },
    {
      name: t.earlyAdopter.name,
      monthly: PLANS.earlyAdopter.usd,
      per: PLANS.earlyAdopter.per,
      usdValue: 5.99,
      mpLink: PLANS.earlyAdopter.mpLink,
      tagline: t.earlyAdopter.tagline,
      features: t.earlyAdopter.features,
      cta: t.earlyAdopter.cta,
      mailto:
        locale === "es"
          ? "mailto:hello@talkitdown.dev?subject=Early%20Adopter%20(AR)"
          : "mailto:hello@talkitdown.dev?subject=Early%20Adopter",
      featured: true,
    },
    {
      name: t.pro.name,
      monthly: PLANS.pro.usd,
      per: PLANS.pro.per,
      usdValue: 7.99,
      mpLink: PLANS.pro.mpLink,
      tagline: t.pro.tagline,
      features: t.pro.features,
      cta: t.pro.cta,
      mailto:
        locale === "es"
          ? "mailto:hello@talkitdown.dev?subject=Pro%20(AR)"
          : "mailto:hello@talkitdown.dev?subject=Pro",
      soon: true,
    },
    {
      name: t.teams.name,
      monthly: PLANS.teams.usd,
      per: PLANS.teams.per,
      usdValue: 10,
      mpLink: PLANS.teams.mpLink,
      tagline: t.teams.tagline,
      features: t.teams.features,
      cta: t.teams.cta,
      mailto:
        locale === "es"
          ? "mailto:hello@talkitdown.dev?subject=Teams%20(AR)"
          : "mailto:hello@talkitdown.dev?subject=Teams",
      soon: true,
    },
    {
      name: t.enterprise.name,
      monthly: t.enterprise.cta,
      tagline: t.enterprise.tagline,
      features: t.enterprise.features,
      cta: t.enterprise.cta,
      mailto: "mailto:hello@talkitdown.dev?subject=Enterprise",
      soon: true,
    },
  ];

  const ars = mode === "ars";

  return (
    <section
      id="pricing"
      className="scroll-mt-20 border-b border-border bg-card py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex flex-wrap items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.pricing.header}</p>
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode("usd")}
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
                onClick={() => setMode("ars")}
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
                {copy.pricing.monthly}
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
                {copy.pricing.yearly}
              </Label>
            </div>
          </div>
        </div>

        <h2 className="t-display mb-6 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.pricing.title}
        </h2>
        <p className="t-meta mb-10 text-muted-foreground">
          {ars
            ? rate
              ? copy.pricing.noteArs
              : copy.pricing.noteArsPending
            : yearly
              ? copy.pricing.noteYearly
              : copy.pricing.noteUsd}
        </p>

        <div>
          <p className="t-label mb-4 text-foreground">
            {copy.pricing.available}
          </p>
          <div className="grid gap-5 md:grid-cols-2">
            {TIERS.filter((tier) => !tier.soon).map((tier) => (
              <TierCard key={tier.name} tier={tier} mode={mode} rate={rate} />
            ))}
          </div>
        </div>

        <div className="mt-10 border border-border bg-background">
          <div className="border-b border-border px-5 py-3">
            <span className="t-label text-muted-foreground">
              {copy.pricing.coming}
            </span>
          </div>
          <div className="divide-y divide-border">
            {TIERS.filter((tier) => tier.soon).map((tier) => (
              <div
                key={tier.name}
                className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-4"
              >
                <span className="t-title text-xs text-foreground">
                  {tier.name}
                </span>
                <span className="t-body flex-1 text-sm text-muted-foreground sm:px-6">
                  {tier.tagline}
                </span>
                <span className="t-label border border-border px-1.5 py-0.5 text-muted-foreground">
                  Soon
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center gap-3 text-center">
          <Separator className="mb-2" />
          <p className="t-meta text-muted-foreground">
            {ars ? copy.pricing.noteArs : copy.pricing.noteUsd}
          </p>
          <p className="t-body text-sm text-muted-foreground">
            <span className="font-mono text-primary">
              {copy.pricing.slotsLead}
            </span>
            {copy.pricing.slots}
          </p>
        </div>
      </div>
    </section>
  );
}

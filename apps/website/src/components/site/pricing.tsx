"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Tier = {
  name: string;
  monthly: string;
  per?: string;
  tagline: string;
  features: string[];
  cta: string;
  href: string;
  soon?: boolean;
  featured?: boolean;
};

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
    href: "#download",
    soon: true,
  },
  {
    name: "Early Adopter",
    monthly: "$5.99",
    per: "/mo",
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
    href: "mailto:hello@talkitdown.dev?subject=Early%20Adopter",
    featured: true,
  },
  {
    name: "Pro",
    monthly: "$7.99",
    per: "/mo",
    tagline: "For anyone who talks more than they type.",
    features: [
      "Unlimited dictation and transcription",
      "Unlimited transcript history",
      "AI meeting summaries",
      "AI action items",
      "Watermark-free export",
    ],
    cta: "Get Pro",
    href: "mailto:hello@talkitdown.dev?subject=Pro",
    soon: true,
  },
  {
    name: "Teams",
    monthly: "$15.99",
    per: "/seat/mo",
    tagline: "For teams that live in meetings.",
    features: [
      "Everything in Pro, per seat",
      "AI meeting summaries",
      "Centralized billing, per-seat privacy",
      "Priority support",
    ],
    cta: "Contact us",
    href: "mailto:hello@talkitdown.dev?subject=Teams",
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
    href: "mailto:hello@talkitdown.dev?subject=Enterprise",
    soon: true,
  },
];

function TierCard({ tier }: { tier: Tier }) {
  return (
    <Card
      className={cn(
        "relative flex flex-col border-border/70 bg-card/60",
        tier.featured && "border-primary/50 bg-primary/8 card-glow"
      )}
    >
      <CardHeader>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold tracking-tight">{tier.name}</h3>
          {tier.featured && (
            <Badge className="bg-primary text-primary-foreground">
              Best value
            </Badge>
          )}
          {tier.soon && (
            <Badge variant="secondary" className="font-medium">
              Coming soon
            </Badge>
          )}
        </div>
        <div className="mt-3 flex items-baseline gap-1">
          <span className="text-4xl font-semibold tracking-tight">
            {tier.monthly}
          </span>
          {tier.per && (
            <span className="text-muted-foreground">{tier.per}</span>
          )}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{tier.tagline}</p>
      </CardHeader>
      <CardContent className="flex-1">
        <ul className="space-y-2.5">
          {tier.features.map((feature) => (
            <li
              key={feature}
              className="flex items-start gap-2 text-sm text-muted-foreground"
            >
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />
              {feature}
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter>
        {tier.soon ? (
          <Button variant="outline" className="w-full" disabled>
            {tier.cta}
          </Button>
        ) : (
          <Button className="w-full" asChild>
            <a href={tier.href}>{tier.cta}</a>
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

export function Pricing() {
  const [yearly, setYearly] = React.useState(false);

  return (
    <section id="pricing" className="scroll-mt-20 border-y border-border/60 bg-card/30 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Pricing
          </h2>
          <p className="mt-3 text-muted-foreground">
            Start free. Upgrade when the voice outgrows the keyboard.
          </p>

          <div className="mt-8 flex items-center justify-center gap-3">
            <Label
              htmlFor="billing-toggle"
              className={cn(!yearly && "text-foreground")}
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
              className={cn(yearly && "text-foreground")}
            >
              Yearly
            </Label>
          </div>
          {yearly && (
            <p className="mt-2 text-xs text-muted-foreground">
              Yearly billing pays the same monthly rate in one annual payment.
            </p>
          )}
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-5">
          {TIERS.map((tier) => (
            <TierCard key={tier.name} tier={tier} />
          ))}
        </div>

        <div className="mx-auto mt-10 flex max-w-2xl flex-col items-center gap-3 text-center">
          <Separator className="mb-2" />
          <p className="text-sm text-muted-foreground">
            No credit card required to start.
          </p>
          <p className="text-sm font-medium">
            <span className="text-primary">150 of 150</span> Early Adopter
            slots left — lock in the lowest price forever and shape the
            product directly.
          </p>
        </div>
      </div>
    </section>
  );
}

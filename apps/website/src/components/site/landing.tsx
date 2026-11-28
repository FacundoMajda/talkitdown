"use client";

import { LocaleProvider, useLangEffect, type Locale } from "@/lib/i18n";
import { setPricingDefaultMode } from "@/lib/pricing";
import { AnnouncementBar } from "@/components/site/announcement-bar";
import { Navbar } from "@/components/site/navbar";
import { SiteFooter } from "@/components/site/footer";
import { Hero } from "@/components/site/hero";
import { StatsStrip, WorksMarquee } from "@/components/site/social-proof";
import { HowItWorks } from "@/components/site/how-it-works";
import { Features } from "@/components/site/features";
import { UseCases } from "@/components/site/use-cases";
import { Comparison } from "@/components/site/comparison";
import { Privacy } from "@/components/site/privacy";
import { Pricing } from "@/components/site/pricing";
import { Faq } from "@/components/site/faq";
import { Updates } from "@/components/site/updates";
import { DownloadCta } from "@/components/site/cta";
import { JsonLd } from "@/components/site/json-ld";

function Body({ locale }: { locale: Locale }) {
  useLangEffect();
  // The Spanish route is the Argentina-facing one: pesos + Mercado Pago by default.
  setPricingDefaultMode(locale === "es" ? "ars" : "usd");

  return (
    <div className="flex min-h-svh flex-col">
      <JsonLd locale={locale} />
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1">
        <Hero />
        <StatsStrip />
        <WorksMarquee />
        <HowItWorks />
        <Features />
        <UseCases />
        <Comparison />
        <Privacy />
        <Pricing />
        <Faq />
        <Updates />
        <DownloadCta />
      </main>
      <SiteFooter />
    </div>
  );
}

export function Landing({ locale }: { locale: Locale }) {
  return (
    <LocaleProvider locale={locale}>
      <Body locale={locale} />
    </LocaleProvider>
  );
}

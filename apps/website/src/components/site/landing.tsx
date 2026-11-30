"use client";

import { LocaleProvider, useCopy, useLangEffect, type Locale } from "@/lib/i18n";
import { setPricingDefaultMode } from "@/lib/pricing";
import { AnnouncementBar } from "@/components/site/announcement-bar";
import { Navbar } from "@/components/site/navbar";
import { SiteFooter } from "@/components/site/footer";
import { Hero } from "@/components/site/hero";
import { Demo } from "@/components/site/demo";
import { Product } from "@/components/site/product";
import { SocialBand } from "@/components/site/social-band";
import { HowItWorks } from "@/components/site/how-it-works";
import { Privacy } from "@/components/site/privacy";
import { UseCases } from "@/components/site/use-cases";
import { Comparison } from "@/components/site/comparison";
import { Pricing } from "@/components/site/pricing";
import { Faq } from "@/components/site/faq";
import { Updates } from "@/components/site/updates";
import { StatsRow } from "@/components/site/stats-row";
import { JsonLd } from "@/components/site/json-ld";

function Body({ locale }: { locale: Locale }) {
  const copy = useCopy();
  useLangEffect();
  setPricingDefaultMode(locale === "es" ? "ars" : "usd");

  return (
    <div className="flex min-h-svh flex-col">
      <JsonLd locale={locale} />
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1">
        <Hero />

        <section className="border-b border-border bg-card">
          <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
            <StatsRow items={copy.metrics} />
          </div>
        </section>

        <Demo />
        <Product />
        <SocialBand />
        <HowItWorks />
        <Privacy />
        <UseCases />
        <Comparison />
        <Pricing />
        <Faq />
        <Updates />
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

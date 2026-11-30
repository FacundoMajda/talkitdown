"use client";

import { LocaleProvider, useCopy, useLangEffect, type Locale } from "@/lib/i18n";
import { setPricingDefaultMode } from "@/lib/pricing";
import { AnnouncementBar } from "@/components/site/announcement-bar";
import { Navbar } from "@/components/site/navbar";
import { SiteFooter } from "@/components/site/footer";
import { Hero } from "@/components/site/hero";
import { Directions } from "@/components/site/directions";
import { Demo } from "@/components/site/demo";
import { Product } from "@/components/site/product";
import { Privacy } from "@/components/site/privacy";
import { Compatibility } from "@/components/site/compatibility";
import { Comparison } from "@/components/site/comparison";
import { Pricing } from "@/components/site/pricing";
import { Faq } from "@/components/site/faq";
import { Updates } from "@/components/site/updates";
import { JsonLd } from "@/components/site/json-ld";

function Body({ locale }: { locale: Locale }) {
  useCopy();
  useLangEffect();
  setPricingDefaultMode(locale === "es" ? "ars" : "usd");

  return (
    <div className="flex min-h-svh flex-col">
      <JsonLd locale={locale} />
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1">
        <Hero />
        <Directions />
        <Demo />
        <Product />
        <Privacy />
        <Compatibility />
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

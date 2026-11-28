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

export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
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

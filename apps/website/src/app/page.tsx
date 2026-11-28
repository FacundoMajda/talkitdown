import { AnnouncementBar } from "@/components/site/announcement-bar";
import { Navbar } from "@/components/site/navbar";
import { SiteFooter } from "@/components/site/footer";
import { Hero } from "@/components/site/hero";
import { StatsStrip, WorksMarquee } from "@/components/site/social-proof";

export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1">
        <Hero />
        <StatsStrip />
        <WorksMarquee />
      </main>
      <SiteFooter />
    </div>
  );
}

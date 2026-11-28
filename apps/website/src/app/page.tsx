import { AnnouncementBar } from "@/components/site/announcement-bar";
import { Navbar } from "@/components/site/navbar";
import { SiteFooter } from "@/components/site/footer";

export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
      <AnnouncementBar />
      <Navbar />
      <main className="flex-1">
        <section className="mx-auto max-w-7xl px-6 py-32 text-center">
          <h1 className="text-4xl font-semibold tracking-tight">
            talkitdown — under construction
          </h1>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

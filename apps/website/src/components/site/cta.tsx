import { Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GithubIcon } from "@/components/site/icons";

const RELEASES_URL = "https://github.com/FacundoMajda/talkitdown/releases";

export function DownloadCta() {
  return (
    <section id="download" className="scroll-mt-20 pb-28 pt-8">
      <div className="mx-auto max-w-5xl px-6">
        <div className="relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-b from-primary/12 to-card/40 px-6 py-16 text-center card-glow sm:px-16">
          <div
            className="absolute inset-0 bg-grid opacity-60"
            aria-hidden
          />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <ShieldCheck className="size-3.5" />
              Nothing leaves this machine
            </span>

            <h2 className="mt-6 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              Install now. Talk. It appears.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-balance text-muted-foreground">
              One download, no account, no credit card. Dictation and
              transcription that answer only to you.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" className="h-12 px-7 text-base" asChild>
                <a href={RELEASES_URL} target="_blank" rel="noreferrer">
                  <Download className="size-4.5" />
                  Download for Windows
                </a>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 px-7 text-base"
                asChild
              >
                <a href={RELEASES_URL} target="_blank" rel="noreferrer">
                  macOS / Linux
                </a>
              </Button>
              <Button size="lg" variant="ghost" className="h-12 px-5" asChild>
                <a
                  href="https://github.com/FacundoMajda/talkitdown"
                  target="_blank"
                  rel="noreferrer"
                >
                  <GithubIcon className="size-4.5" />
                  Source
                </a>
              </Button>
            </div>

            <p className="mt-4 text-sm text-muted-foreground">
              Requires 4 GB RAM · 100% offline · CPU-only · Zero data collected
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

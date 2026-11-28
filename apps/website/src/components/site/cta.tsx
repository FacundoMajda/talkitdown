import { Download } from "lucide-react";
import { GithubIcon } from "@/components/site/icons";

const RELEASES_URL = "https://github.com/FacundoMajda/talkitdown/releases";

export function DownloadCta() {
  return (
    <section id="download" className="scroll-mt-20 py-28">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Install ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            nothing leaves this machine
          </p>
        </div>

        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            <h2 className="t-display text-balance text-[clamp(2rem,5vw,4.5rem)] text-foreground">
              Install now. <span className="text-primary">Talk.</span> It
              appears.
            </h2>
            <p className="t-body mt-5 max-w-[52ch] text-muted-foreground">
              One download, no account, no credit card. Dictation and
              transcription that answer only to you.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Download className="size-4" />
                Download for Windows
              </a>
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center rounded-lg border border-border bg-background px-6 text-sm font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-secondary"
              >
                macOS / Linux
              </a>
              <a
                href="https://github.com/FacundoMajda/talkitdown"
                target="_blank"
                rel="noreferrer"
                className="t-label inline-flex h-12 items-center gap-2 px-2 text-muted-foreground transition-colors hover:text-primary"
              >
                <GithubIcon className="size-4" />
                Source
              </a>
            </div>
          </div>

          <div className="border border-border bg-card">
            <div className="border-b border-border px-5 py-3">
              <span className="t-label text-muted-foreground">
                System requirements
              </span>
            </div>
            <dl className="divide-y divide-border">
              {[
                ["RAM", "4 GB"],
                ["GPU", "None — CPU-only"],
                ["Internet", "Not required"],
                ["Account", "Not required"],
                ["Data collected", "Zero"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between px-5 py-3"
                >
                  <dt className="t-meta text-muted-foreground">{k}</dt>
                  <dd className="t-meta font-medium text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { Download } from "lucide-react";
import { Reveal } from "@/utils";
import { GithubIcon } from "@/components/site/icons";
import { InstallLine } from "@/components/site/install-line";
import { useCopy } from "@/lib/i18n";

const RELEASES_URL = "https://github.com/FacundoMajda/talkitdown/releases";
const GITHUB_URL = "https://github.com/FacundoMajda/talkitdown";

export function Hero() {
  const copy = useCopy();
  const h = copy.hero;

  return (
    <section
      id="banner"
      className="relative overflow-hidden border-b border-border"
    >
      <div className="absolute inset-0 z-0 bg-grid-faint" aria-hidden />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-16 pt-16 md:px-[6vw] md:pt-20">
        <p className="t-label text-primary">{h.kicker}</p>

        <Reveal delay={25}>
          <h1
            className="t-display mt-5 text-foreground"
            style={{ fontSize: "clamp(2.5rem, 6.5vw, 5.5rem)" }}
          >
            {h.title}
          </h1>
          <p className="t-title mt-4 text-xl text-foreground md:text-2xl">
            {h.sub}
          </p>
          <p className="t-body mt-4 max-w-[58ch] text-lg text-muted-foreground">
            {h.body}
          </p>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Download className="size-4" />
              {h.downloadCta}
            </a>
            <span className="t-label inline-flex items-center gap-3 text-muted-foreground">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="transition-colors hover:text-primary"
              >
                {h.osWin}
              </a>
              <span aria-hidden>·</span>
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="transition-colors hover:text-primary"
              >
                {h.osMac}
              </a>
              <span aria-hidden>·</span>
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="transition-colors hover:text-primary"
              >
                {h.osLinux}
              </a>
              <span aria-hidden>·</span>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 transition-colors hover:text-primary"
              >
                <GithubIcon className="size-3.5" />
                GitHub
              </a>
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {[h.chips.uploads, h.chips.cpu, h.chips.openSource].map((chip) => (
              <span
                key={chip}
                className="t-label border border-border bg-card px-3 py-1.5 text-muted-foreground"
              >
                {chip}
              </span>
            ))}
          </div>

          <p className="t-meta mt-3 text-muted-foreground">
            {h.downloadNote}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="t-meta text-muted-foreground">
              {h.installLabel}
            </span>
            <InstallLine command={h.install} />
            <span className="t-meta text-muted-foreground">
              {h.installNote}
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

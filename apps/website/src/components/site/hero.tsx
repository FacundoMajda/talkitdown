"use client";

import { Download } from "lucide-react";
import { Reveal } from "@/utils";
import { GithubIcon } from "@/components/site/icons";
import { InstallLine } from "@/components/site/install-line";
import { useCopy } from "@/lib/i18n";

const RELEASES_URL = "https://github.com/FacundoMajda/talkitdown/releases";

export function Hero() {
  const copy = useCopy();
  return (
    <section
      id="banner"
      className="relative overflow-hidden border-b border-border"
    >
      <div className="absolute inset-0 z-0 bg-grid-faint" aria-hidden />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-16 pt-20 md:px-[6vw] md:pt-24">
        <p className="t-label text-primary">{copy.hero.kicker}</p>

        <Reveal delay={25}>
          <h1
            className="t-display mt-5 text-foreground"
            style={{ fontSize: "clamp(2.5rem, 7vw, 6rem)" }}
          >
            {copy.hero.titleA}
            <span className="text-primary">{copy.hero.titleB}</span>
          </h1>
          <p className="t-title mt-4 text-xl text-foreground md:text-2xl">
            {copy.hero.signature}
          </p>
          <p className="t-body mt-4 max-w-[58ch] text-lg text-muted-foreground">
            {copy.hero.body}
          </p>
          <p className="t-meta mt-5 inline-flex items-center gap-2 text-muted-foreground">
            <span className="size-1.5 rounded-full bg-emerald-600 animate-pulse-dot" />
            {copy.hero.boundary}
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            {copy.hero.tags.map((tag) => (
              <span
                key={tag}
                className="t-label border border-border bg-card px-3 py-1.5 text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Download className="size-4" />
              {copy.hero.ctaWin}
            </a>
            <span className="t-label inline-flex h-11 items-center gap-3 text-muted-foreground">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="transition-colors hover:text-primary"
              >
                macOS · Linux
              </a>
              <span aria-hidden>·</span>
              <a
                href="https://github.com/FacundoMajda/talkitdown"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 transition-colors hover:text-primary"
              >
                <GithubIcon className="size-3.5" />
                GitHub
              </a>
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="t-meta text-muted-foreground">
              {copy.hero.installLabel}
            </span>
            <InstallLine command={copy.hero.install} />
            <span className="t-meta text-muted-foreground">
              {copy.hero.installNote}
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

"use client";

import { ArrowUpRight, Download } from "lucide-react";
import { Reveal } from "@/utils";
import { GithubIcon } from "@/components/site/icons";
import { useCopy } from "@/lib/i18n";

const MARQUEE =
  "works with vs code · slack · gmail · notion · obsidian · chrome · discord · word · terminal · figma · linear · whatsapp · ";

export function Hero() {
  const copy = useCopy();

  return (
    <section
      id="banner"
      className="relative overflow-hidden border-b border-border"
    >
      <div className="absolute inset-0 z-0 bg-grid-faint" aria-hidden />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-16 pt-20 md:px-[6vw] md:pt-24">
        <div className="flex flex-col gap-12 lg:flex-row lg:items-end lg:justify-between">
          <div className="w-full lg:max-w-[62%]">
            <Reveal>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <a
                  href="https://github.com/FacundoMajda/talkitdown"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-secondary"
                >
                  <GithubIcon className="size-4" />
                  GitHub
                  <ArrowUpRight className="size-3 text-muted-foreground" />
                </a>
                <span className="t-meta inline-flex h-9 items-center rounded-lg border border-border bg-background px-3 text-muted-foreground">
                  {copy.hero.pill}
                </span>
              </div>
            </Reveal>

            <Reveal delay={25}>
              <h1
                className="t-display text-foreground"
                style={{ fontSize: "clamp(2.5rem, 7vw, 6.5rem)" }}
              >
                {copy.hero.titleA}
                <span className="text-primary">{copy.hero.titleB}</span>
              </h1>
              <p className="t-label mt-3 text-muted-foreground md:text-[0.975rem]">
                {copy.hero.kicker}
              </p>
            </Reveal>

            <Reveal delay={50}>
              <p className="t-body mt-4 max-w-[58ch] text-lg text-muted-foreground md:text-xl">
                {copy.hero.bodyA}
                <span className="text-primary">{copy.hero.bodyB}</span>
                {copy.hero.bodyC}
              </p>
            </Reveal>

            <Reveal delay={100}>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href="#download"
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Download className="size-4" />
                  {copy.hero.ctaWin}
                </a>
                <a
                  href="#download"
                  className="inline-flex h-11 items-center rounded-lg border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-secondary"
                >
                  {copy.hero.ctaOther}
                </a>
              </div>

              <div
                className="mt-8 overflow-hidden"
                style={{
                  maskImage:
                    "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
                  WebkitMaskImage:
                    "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
                }}
              >
                <div className="t-meta flex w-max animate-marquee whitespace-nowrap uppercase text-muted-foreground">
                  <span>{MARQUEE}</span>
                  <span>{MARQUEE}</span>
                </div>
              </div>
            </Reveal>
          </div>

          <Reveal delay={300}>
            <div className="lg:text-right">
              <h5 className="font-mono text-5xl tabular-nums text-primary md:text-6xl">
                {copy.hero.stat0}
              </h5>
              <p className="t-label mt-1 text-muted-foreground">
                {copy.hero.stat0Label}
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

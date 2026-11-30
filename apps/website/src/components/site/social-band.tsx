"use client";

import * as React from "react";
import { Star } from "lucide-react";
import { StatsBand } from "@/components/site/odometer";
import { useCopy } from "@/lib/i18n";
import {
  getStatsServerSnapshot,
  getStatsSnapshot,
  subscribeStats,
} from "@/lib/github-stats";

const GITHUB_URL = "https://github.com/FacundoMajda/talkitdown";

export function SocialBand() {
  const copy = useCopy();
  const stats = React.useSyncExternalStore(
    subscribeStats,
    getStatsSnapshot,
    getStatsServerSnapshot
  );

  return (
    <section id="social" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-14 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.social.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.social.meta}
          </p>
        </div>

        <p className="t-display text-center text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.social.title}
        </p>

        <div className="mt-12">
          <StatsBand stats={stats} />
        </div>

        <div className="mt-10 text-center">
          <a
            href={`${GITHUB_URL}/stargazers`}
            target="_blank"
            rel="noreferrer"
            className="t-label inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-muted-foreground transition-colors hover:border-foreground/30 hover:text-primary"
          >
            <Star className="size-4" />
            {copy.social.starLink}
          </a>
        </div>

        <div className="systems-grid mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {copy.social.items.map(({ title, body }) => (
            <div key={title}>
              <h3 className="t-title mb-3 text-sm text-foreground">{title}</h3>
              <p className="t-body text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

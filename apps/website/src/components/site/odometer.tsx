"use client";

import * as React from "react";
import { useCopy } from "@/lib/i18n";

function Digit({ d }: { d: number }) {
  return (
    <span className="inline-block h-[1em] overflow-hidden align-baseline">
      <span
        className="flex flex-col transition-transform duration-1000 ease-out"
        style={{ transform: `translateY(-${d}em)` }}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span key={n} className="h-[1em] leading-[1em]">
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}

export function Odometer({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="tabular-nums">—</span>;
  }
  const chars = value.toLocaleString("en-US").split("");
  return (
    <span className="inline-flex tabular-nums" aria-label={String(value)}>
      {chars.map((ch, i) =>
        /\d/.test(ch) ? (
          <Digit key={`${i}-${ch}`} d={Number(ch)} />
        ) : (
          <span key={`${i}-${ch}`}>{ch}</span>
        )
      )}
    </span>
  );
}

interface GhStats {
  stars: number;
  forks: number;
  downloads: number;
}

export function StatsBand({ stats }: { stats: GhStats | null }) {
  const copy = useCopy();
  const items: { key: string; value: number | null }[] = stats
    ? [
        { key: copy.social.stars, value: stats.stars },
        { key: copy.social.downloads, value: stats.downloads },
        { key: copy.social.forks, value: stats.forks },
      ]
    : [];

  return (
    <div className="flex flex-wrap items-end justify-center gap-x-16 gap-y-8">
      {items.length === 0
        ? [0, 1, 2].map((i) => (
            <span key={i} className="h-16 w-28 animate-pulse bg-secondary" />
          ))
        : items.map(({ key, value }) => (
            <div key={key} className="text-center">
              <div className="font-mono text-5xl text-primary md:text-6xl">
                <Odometer value={value} />
              </div>
              <p className="t-label mt-2 text-muted-foreground">{key}</p>
            </div>
          ))}
    </div>
  );
}

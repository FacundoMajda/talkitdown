"use client";

import { useCopy } from "@/lib/i18n";

export function Compatibility() {
  const copy = useCopy();
  return (
    <section className="border-b border-border bg-card py-20">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <h2 className="t-display text-2xl text-foreground sm:text-3xl">
          {copy.compatibility.title}
        </h2>
        <ul className="mt-8 grid gap-3 md:grid-cols-2">
          {copy.compatibility.items.map((item) => (
            <li
              key={item}
              className="t-body flex items-start gap-2.5 text-sm text-muted-foreground"
            >
              <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

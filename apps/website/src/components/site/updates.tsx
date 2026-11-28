import { ArrowUpRight } from "lucide-react";

const RELEASES = [
  {
    version: "v0.5.5",
    date: "2026-08-24",
    title: "LLM Pipeline Stabilization",
    summary:
      "Security audit pass, three live-API fixes for chat and summarize, transport rewritten on Vercel AI SDK v7.",
  },
  {
    version: "v0.5.4",
    date: "2026-08-21",
    title: "The AI Update",
    summary:
      "Streaming summaries, meeting templates, bring-your-own-key providers, and a full AI settings tab.",
  },
  {
    version: "v0.5.3",
    date: "2026-08-19",
    title: "UX enhancements",
    summary:
      "Interface polish across the app — less friction between you and the words.",
  },
];

export function Updates() {
  return (
    <section id="about" className="scroll-mt-20 border-b border-border bg-card py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Changelog ]</p>
          <a
            href="https://github.com/FacundoMajda/talkitdown/releases"
            target="_blank"
            rel="noreferrer"
            className="t-label group inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-primary"
          >
            All releases
            <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          Shipped, not promised.
        </h2>

        <div className="border-t border-border">
          {RELEASES.map(({ version, date, title, summary }) => (
            <div key={version} className="grid gap-2 border-b border-border py-7 md:grid-cols-[11rem_1fr_1.6fr] md:items-baseline md:gap-6">
              <div className="flex items-baseline gap-3">
                <span className="t-meta text-primary">{version}</span>
                <span className="t-meta text-muted-foreground">{date}</span>
              </div>
              <h3 className="t-title text-sm text-foreground">{title}</h3>
              <p className="t-body text-sm text-muted-foreground">{summary}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

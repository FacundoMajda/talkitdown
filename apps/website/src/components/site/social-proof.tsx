import { StatsRow } from "@/components/site/stats-row";

const STATS = [
  { value: "0 bytes", label: "uploaded — ever", detail: "No server exists to send your voice to." },
  { value: "CPU-only", label: "no GPU required", detail: "Runs on the machine you already have." },
  { value: "On-disk", label: "transcripts stay local", detail: "Plain markdown files you own." },
  { value: "3 platforms", label: "Windows · Mac · Linux", detail: "One native app, install and go." },
];

export function StatsStrip() {
  return (
    <section className="border-b border-border bg-card">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <StatsRow items={STATS} />
      </div>
    </section>
  );
}

const APPS = [
  "VS Code",
  "Slack",
  "Gmail",
  "Notion",
  "Obsidian",
  "Chrome",
  "Discord",
  "Word",
  "Terminal",
  "Figma",
  "Linear",
  "WhatsApp",
  "Cursor",
  "Docs",
];

export function WorksMarquee() {
  return (
    <section className="py-20">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-8 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Writes into any app ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            wherever your cursor is
          </p>
        </div>
        <div
          className="overflow-hidden"
          style={{
            maskImage:
              "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
            WebkitMaskImage:
              "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
          }}
        >
          <div className="flex w-max animate-marquee items-center gap-3">
            {[...APPS, ...APPS].map((app, i) => (
              <span
                key={`${app}-${i}`}
                className="t-label inline-flex items-center border border-border bg-card px-4 py-2 text-muted-foreground"
              >
                {app}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

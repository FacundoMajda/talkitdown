import { AudioLines } from "lucide-react";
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

const APPS: { name: string; icon?: string; lucide?: boolean }[] = [
  { name: "VS Code", icon: "/icons/vscode.svg" },
  { name: "Slack", icon: "/icons/slack.svg" },
  { name: "Gmail", icon: "/icons/gmail.svg" },
  { name: "Notion", icon: "/icons/notion.svg" },
  { name: "Obsidian", icon: "/icons/obsidian.svg" },
  { name: "Chrome", icon: "/icons/chrome.svg" },
  { name: "Discord", icon: "/icons/discord.svg" },
  { name: "Figma", icon: "/icons/figma.svg" },
  { name: "Linear", icon: "/icons/linear.svg" },
  { name: "WhatsApp", icon: "/icons/whatsapp.svg" },
  { name: "Cursor", icon: "/icons/cursor.svg" },
  { name: "Docs", icon: "/icons/gdocs.svg" },
  { name: "Terminal", lucide: true },
];

const SOURCES: { name: string; icon?: string; lucide?: boolean }[] = [
  { name: "Zoom", icon: "/icons/zoom.svg" },
  { name: "Google Meet", icon: "/icons/meet.svg" },
  { name: "YouTube", icon: "/icons/youtube.svg" },
  { name: "Spotify", icon: "/icons/spotify.svg" },
  { name: "Webex", icon: "/icons/webex.svg" },
  { name: "Twitch", icon: "/icons/twitch.svg" },
  { name: "Discord", icon: "/icons/discord.svg" },
  { name: "Lectures", lucide: true },
  { name: "Podcasts", lucide: true },
];

function MarqueeRow({
  items,
  reverse,
}: {
  items: { name: string; icon?: string; lucide?: boolean }[];
  reverse?: boolean;
}) {
  return (
    <div
      className="overflow-hidden"
      style={{
        maskImage:
          "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
        ...(reverse ? { animationDirection: "reverse" } : {}),
      }}
    >
      <div
        className="flex w-max items-center gap-3 animate-marquee"
        style={reverse ? { animationDirection: "reverse" } : undefined}
      >
        {[...items, ...items].map((item, i) => (
          <span
            key={`${item.name}-${i}`}
            className="t-label inline-flex items-center gap-2 border border-border bg-card px-4 py-2 text-muted-foreground"
          >
            {item.icon ? (
              // Brand marks are static local assets; next/image adds nothing here.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.icon} alt="" aria-hidden className="size-4" />
            ) : (
              <AudioLines className="size-4" aria-hidden />
            )}
            {item.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function WorksMarquee() {
  return (
    <section className="py-20">
      <div className="mx-auto max-w-7xl space-y-10 px-6 md:px-[6vw]">
        <div className="mb-2 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Two modes, any app ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            dictation + transcription
          </p>
        </div>

        <div>
          <p className="t-label mb-4 text-foreground">
            Dictation — writes into any app
          </p>
          <MarqueeRow items={APPS} />
        </div>

        <div>
          <p className="t-label mb-4 text-foreground">
            Transcription — hears anything your speakers play
          </p>
          <MarqueeRow items={SOURCES} reverse />
        </div>
      </div>
    </section>
  );
}

import { Bot } from "lucide-react";

const STEPS = [
  {
    title: "You speak or play audio",
    body: "Talk into your mic or let talkitdown capture your speakers for system audio transcription. Works with any app — meetings, videos, calls, podcasts.",
  },
  {
    title: "Local transcription on your CPU",
    body: "The speech model runs locally on your CPU. No cloud, no upload, no latency. Audio never leaves your computer — private speech to text by design.",
  },
  {
    title: "Text appears where you need it",
    body: "Dictations land in your active text field. Transcripts are saved to your machine. Both work offline, instantly — no internet required.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ How it works ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            three steps · zero configuration
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          Install, pick a hotkey, talk.
        </h2>

        <div className="grid gap-8 md:grid-cols-3 md:divide-x md:divide-border">
          {STEPS.map(({ title, body }, i) => (
            <div key={title} className={i > 0 ? "md:pl-8" : ""}>
              <span className="font-mono text-sm text-primary">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="t-title mt-3 text-sm text-foreground">{title}</h3>
              <p className="t-body mt-3 text-sm text-muted-foreground">
                {body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex items-center gap-3 border border-border bg-card px-5 py-4">
          <Bot className="size-5 shrink-0 text-primary" />
          <p className="t-body text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">
              No bot joins your calls.
            </span>{" "}
            talkitdown listens to your machine, not your meeting room.
          </p>
        </div>
      </div>
    </section>
  );
}

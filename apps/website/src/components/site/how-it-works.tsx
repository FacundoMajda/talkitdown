import { AudioLines, Bot, Keyboard, Mic } from "lucide-react";

const STEPS = [
  {
    number: "01",
    icon: Mic,
    title: "You speak or play audio",
    body: "Talk into your mic or let talkitdown capture your speakers for system audio transcription. Works with any app — meetings, videos, calls, podcasts.",
  },
  {
    number: "02",
    icon: AudioLines,
    title: "Local transcription on your CPU",
    body: "The speech model runs locally on your CPU. No cloud, no upload, no latency. Audio never leaves your computer — private speech to text by design.",
  },
  {
    number: "03",
    icon: Keyboard,
    title: "Text appears where you need it",
    body: "Dictations land in your active text field. Transcripts are saved to your machine. Both work offline, instantly — no internet required.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            How it works
          </h2>
          <p className="mt-3 text-muted-foreground">
            Three steps, zero configuration. Install, pick a hotkey, talk.
          </p>
        </div>

        <div className="relative mt-16 grid gap-8 md:grid-cols-3">
          <div
            className="absolute inset-x-16 top-10 hidden h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent md:block"
            aria-hidden
          />
          {STEPS.map(({ number, icon: Icon, title, body }) => (
            <div key={number} className="relative text-center md:text-left">
              <div className="mx-auto flex size-20 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 md:mx-0">
                <Icon className="size-8 text-primary" />
              </div>
              <span className="mt-6 block font-mono text-sm font-medium text-primary">
                {number}
              </span>
              <h3 className="mt-2 text-xl font-semibold tracking-tight">
                {title}
              </h3>
              <p className="mt-3 leading-relaxed text-muted-foreground">
                {body}
              </p>
            </div>
          ))}
        </div>

        <div className="mx-auto mt-16 flex max-w-2xl items-center justify-center gap-3 rounded-xl border border-border/70 bg-card/50 px-6 py-4 text-center">
          <Bot className="size-5 shrink-0 text-primary" />
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              No bot joins your calls.
            </span>{" "}
            talkitdown listens to your machine, not your meeting room.
          </p>
        </div>
      </div>
    </section>
  );
}

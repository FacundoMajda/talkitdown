import { Badge } from "@/components/ui/badge";

const FEATURES = [
  {
    title: "Cursor dictation",
    body: "Hit the hotkey, talk, and watch your words land exactly where your cursor is — code editor, email, chat, anywhere.",
    badge: "Dictation",
  },
  {
    title: "System audio transcription",
    body: "Whatever your speakers play — a call, a lecture, a podcast — becomes text in real time. No integrations, no bots.",
    badge: "Transcription",
  },
  {
    title: "Private by architecture",
    body: "No account, no telemetry, no upload path. The privacy is not a promise; it is how the software is built.",
    badge: "Privacy",
  },
  {
    title: "Transcript library",
    body: "Every session is saved as markdown on your disk — searchable, exportable, and readable in any editor.",
    badge: "Storage",
  },
  {
    title: "Streaming AI summaries",
    body: "Turn transcripts into summaries and action items using your own API key. Your key, your provider, your data.",
    badge: "Pro",
  },
  {
    title: "SRT & markdown export",
    body: "Export clean subtitles for your videos or markdown notes for your vault — watermark-free on paid plans.",
    badge: "Export",
  },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 border-b border-border bg-card py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Features ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            two modes · one promise
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          Everything a voice engine should be.
        </h2>

        <div className="systems-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ title, body, badge }) => (
            <div key={title}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="t-title mb-3 text-sm text-foreground">
                  {title}
                </h3>
                <Badge
                  variant="outline"
                  className="shrink-0 rounded-none border-border font-mono text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  {badge}
                </Badge>
              </div>
              <p className="t-body text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

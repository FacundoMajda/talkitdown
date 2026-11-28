const USE_CASES = [
  {
    title: "Offline Dictation for Writers & Coders",
    body: "Speak your code, emails, or drafts into any text field. talkitdown writes at your cursor — no cloud, no latency. Offline dictation software for when you need to type faster than your fingers can go.",
  },
  {
    title: "AI Meeting Notes (Paid Plans)",
    body: "Transcribe meetings locally, then get AI summaries and action items. No bot joins your call, no upload needed. Meeting notes without the busywork — available on Early Adopter and Pro.",
  },
  {
    title: "Transcribe Videos & Podcasts Offline",
    body: "Play a tutorial, lecture, or podcast. talkitdown transcribes everything your speakers play. Save the transcript locally as markdown. Offline audio transcription without uploading files.",
  },
  {
    title: "Private Note-Taking",
    body: "Record voice notes that get transcribed instantly on your CPU. No data leaves your machine. Private speech to text for sensitive conversations, ideas, or research.",
  },
];

export function UseCases() {
  return (
    <section
      id="use-cases"
      className="scroll-mt-20 border-b border-border py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Use cases ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            one engine · four ways
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          From shipping code to keeping a journal.
        </h2>

        <div className="border-t border-border">
          {USE_CASES.map(({ title, body }, i) => (
            <div
              key={title}
              className="group grid gap-3 border-b border-border py-8 md:grid-cols-[3rem_1fr_1.4fr] md:items-baseline"
            >
              <span className="font-mono text-sm text-primary transition-transform group-hover:translate-x-1">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="t-title text-sm text-foreground">{title}</h3>
              <p className="t-body text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

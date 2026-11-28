const PILLARS = [
  {
    title: "No upload path",
    body: "There is no server to send anything to. The network code that would carry your voice away simply does not exist.",
  },
  {
    title: "Runs on your CPU",
    body: "The speech model lives on your disk and runs on your processor. No GPU, no cluster, no queue in someone else's datacenter.",
  },
  {
    title: "No account, no telemetry",
    body: "Install it and it works. No sign-up, no analytics beacon, no crash reporter phoning home with your words.",
  },
];

export function Privacy() {
  return (
    <section id="privacy" className="scroll-mt-20 border-b border-border py-28">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">
            [ Nothing leaves this machine ]
          </p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            privacy by architecture
          </p>
        </div>

        <div className="space-y-3">
          <p className="t-display text-[clamp(1.75rem,5vw,4rem)] text-foreground">
            Said. <span className="text-primary">It appears.</span>
          </p>
          <p className="t-display text-[clamp(1.75rem,5vw,4rem)] text-foreground">
            Heard. <span className="text-primary">It is kept.</span>
          </p>
          <p className="t-display text-[clamp(1.75rem,5vw,4rem)] text-foreground">
            Yours. <span className="text-primary">Only yours.</span>
          </p>
        </div>

        <div className="mt-16 grid gap-8 md:grid-cols-3 md:divide-x md:divide-border">
          {PILLARS.map(({ title, body }, i) => (
            <div key={title} className={i > 0 ? "md:pl-8" : ""}>
              <h3 className="t-title text-sm text-foreground">{title}</h3>
              <p className="t-body mt-3 text-sm text-muted-foreground">
                {body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

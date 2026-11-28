import { CloudOff, Cpu, ShieldCheck } from "lucide-react";

const PILLARS = [
  {
    icon: CloudOff,
    title: "No upload path",
    body: "There is no server to send anything to. The network code that would carry your voice away simply does not exist.",
  },
  {
    icon: Cpu,
    title: "Runs on your CPU",
    body: "The speech model lives on your disk and runs on your processor. No GPU, no cluster, no queue in someone else's datacenter.",
  },
  {
    icon: ShieldCheck,
    title: "No account, no telemetry",
    body: "Install it and it works. No sign-up, no analytics beacon, no crash reporter phoning home with your words.",
  },
];

export function Privacy() {
  return (
    <section id="privacy" className="relative scroll-mt-20 overflow-hidden py-28">
      <div className="absolute inset-0 glow-primary" aria-hidden />
      <div className="relative mx-auto max-w-5xl px-6">
        <p className="text-center text-sm font-medium uppercase tracking-widest text-primary">
          Nothing leaves this machine
        </p>

        <div className="mt-10 space-y-4 text-center">
          <p className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
            Said. <span className="text-gradient">It appears.</span>
          </p>
          <p className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
            Heard. <span className="text-gradient">It is kept.</span>
          </p>
          <p className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
            Yours. <span className="text-gradient">Only yours.</span>
          </p>
        </div>

        <div className="mt-16 grid gap-5 md:grid-cols-3">
          {PILLARS.map(({ icon: Icon, title, body }) => (
            <div
              key={title}
              className="rounded-xl border border-border/70 bg-card/60 p-6"
            >
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/12 ring-1 ring-primary/25">
                <Icon className="size-5 text-primary" />
              </span>
              <h3 className="mt-4 font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

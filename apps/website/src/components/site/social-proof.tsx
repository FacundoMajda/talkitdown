import {
  CloudOff,
  Cpu,
  HardDrive,
  MonitorSmartphone,
} from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const STATS = [
  {
    icon: CloudOff,
    value: "0 bytes",
    label: "uploaded — ever",
    detail: "Audio and text never touch a server.",
  },
  {
    icon: Cpu,
    value: "CPU-only",
    label: "no GPU required",
    detail: "Runs on the machine you already have.",
  },
  {
    icon: HardDrive,
    value: "On-disk",
    label: "your transcripts stay local",
    detail: "Plain files you own and can search.",
  },
  {
    icon: MonitorSmartphone,
    value: "3 platforms",
    label: "Windows · Mac · Linux",
    detail: "One native app, install and go.",
  },
];

export function StatsStrip() {
  return (
    <section className="border-y border-border/60 bg-card/30">
      <div className="mx-auto grid max-w-7xl gap-px overflow-hidden px-6 py-12 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map(({ icon: Icon, value, label, detail }) => (
          <div key={label} className="flex flex-col gap-3 px-2 py-4 sm:px-6">
            <div className="flex items-center gap-2 text-primary">
              <Icon className="size-4" />
              <span className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {value}
              </span>
            </div>
            <div>
              <p className="text-sm font-medium">{label}</p>
              <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
            </div>
          </div>
        ))}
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
    <section className="py-16">
      <div className="mx-auto max-w-7xl px-6">
        <p className="text-center text-sm font-medium uppercase tracking-widest text-muted-foreground">
          Writes into any app you type in
        </p>
        <div className="marquee-mask mt-8 overflow-hidden">
          <div className="flex w-max animate-marquee-slow gap-3">
            {[...APPS, ...APPS].map((app, i) => (
              <span
                key={`${app}-${i}`}
                className="rounded-full border border-border/70 bg-card/60 px-5 py-2.5 text-sm font-medium text-muted-foreground"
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

export function HonestProof() {
  return (
    <section className="py-16">
      <div className="mx-auto max-w-7xl px-6">
        <Card className="border-primary/20 bg-primary/5 card-glow">
          <CardHeader className="items-center text-center">
            <CardTitle className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Proof by design, not by promise
            </CardTitle>
            <CardDescription className="max-w-xl text-balance">
              Most tools ask you to trust a privacy policy. talkitdown needs
              no policy for your voice: there is no server to trust.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </section>
  );
}

import { CloudOff, Cpu, Download, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DictationDemo } from "@/components/site/dictation-demo";

const TRUST = [
  { icon: ShieldCheck, label: "100% offline" },
  { icon: Cpu, label: "CPU-only" },
  { icon: CloudOff, label: "Zero data collected" },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 bg-grid" aria-hidden />
      <div className="absolute inset-0 glow-primary" aria-hidden />
      <div
        className="absolute -top-24 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
        aria-hidden
      />

      <div className="mx-auto max-w-7xl px-6 pt-20 pb-24 sm:pt-28">
        <div className="mx-auto max-w-3xl text-center">
          <Badge
            variant="outline"
            className="mb-6 gap-1.5 border-primary/30 bg-primary/10 px-3 py-1 text-primary"
          >
            <Sparkles className="size-3.5" />
            Privacy-first voice engine
          </Badge>

          <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl md:text-7xl">
            Your voice, <span className="text-gradient">both ways</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed text-muted-foreground sm:text-xl">
            Speak or hear — text appears. Dictate into any text field and
            transcribe anything your computer plays. Everything runs locally on
            your CPU.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" className="h-12 px-6 text-base" asChild>
              <a href="#download">
                <Download className="size-4.5" />
                Download for Windows
              </a>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 px-6 text-base"
              asChild
            >
              <a href="#download">Mac / Linux</a>
            </Button>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Requires 4 GB RAM · No account · No credit card
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {TRUST.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground"
              >
                <Icon className="size-4 text-emerald-400" />
                {label}
              </span>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-16 max-w-3xl">
          <DictationDemo />
        </div>
      </div>
    </section>
  );
}

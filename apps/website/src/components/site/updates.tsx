import { ArrowUpRight, Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const RELEASES = [
  {
    version: "v0.5.5",
    date: "2026-08-24",
    title: "LLM Pipeline Stabilization",
    summary:
      "Security audit pass, three live-API fixes for chat and summarize, transport rewritten on Vercel AI SDK v7.",
  },
  {
    version: "v0.5.4",
    date: "2026-08-21",
    title: "The AI Update",
    summary:
      "Streaming summaries, meeting templates, bring-your-own-key providers, and a full AI settings tab.",
  },
  {
    version: "v0.5.3",
    date: "2026-08-19",
    title: "UX enhancements",
    summary:
      "Interface polish across the app — less friction between you and the words.",
  },
];

export function Updates() {
  return (
    <section id="about" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Badge
              variant="outline"
              className="mb-4 gap-1.5 border-primary/30 bg-primary/10 text-primary"
            >
              <Newspaper className="size-3.5" />
              Changelog
            </Badge>
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Latest updates
            </h2>
            <p className="mt-3 max-w-xl text-muted-foreground">
              Shipped, not promised. Every release is documented in the public
              changelog.
            </p>
          </div>
          <a
            href="https://github.com/FacundoMajda/talkitdown/releases"
            target="_blank"
            rel="noreferrer"
            className="group inline-flex items-center gap-1 text-sm font-medium text-primary"
          >
            All releases
            <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {RELEASES.map((release) => (
            <Card
              key={release.version}
              className="group border-border/70 bg-card/60 transition-colors hover:border-primary/40"
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="font-mono">
                    {release.version}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {release.date}
                  </span>
                </div>
                <CardTitle className="mt-3 text-lg">
                  {release.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {release.summary}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

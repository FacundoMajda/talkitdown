import { Bot, Lock, PenLine, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const USE_CASES = [
  {
    icon: PenLine,
    title: "Offline Dictation for Writers & Coders",
    body: "Speak your code, emails, or drafts into any text field. talkitdown writes at your cursor — no cloud, no latency. Offline dictation software for when you need to type faster than your fingers can go.",
  },
  {
    icon: Bot,
    title: "AI Meeting Notes (Paid Plans)",
    body: "Transcribe meetings locally, then get AI summaries and action items. No bot joins your call, no upload needed. Meeting notes without the busywork — available on Early Adopter and Pro.",
  },
  {
    icon: Play,
    title: "Transcribe Videos & Podcasts Offline",
    body: "Play a tutorial, lecture, or podcast. talkitdown transcribes everything your speakers play. Save the transcript locally as markdown. Offline audio transcription without uploading files.",
  },
  {
    icon: Lock,
    title: "Private Note-Taking",
    body: "Record voice notes that get transcribed instantly on your CPU. No data leaves your machine. Private speech to text for sensitive conversations, ideas, or research.",
  },
];

export function UseCases() {
  return (
    <section id="use-cases" className="scroll-mt-20 border-y border-border/60 bg-card/30 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <Badge
            variant="outline"
            className="mb-4 border-primary/30 bg-primary/10 text-primary"
          >
            Use cases
          </Badge>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            One engine, four ways to use it
          </h2>
          <p className="mt-3 text-muted-foreground">
            From shipping code to keeping a journal — offline, every time.
          </p>
        </div>

        <div className="mt-14 grid gap-5 md:grid-cols-2">
          {USE_CASES.map(({ icon: Icon, title, body }) => (
            <Card
              key={title}
              className="border-border/70 bg-background/60 transition-colors hover:border-primary/40"
            >
              <CardHeader>
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/12 ring-1 ring-primary/25">
                    <Icon className="size-5 text-primary" />
                  </span>
                  <CardTitle className="text-lg">{title}</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

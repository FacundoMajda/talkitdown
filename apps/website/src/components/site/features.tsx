import {
  AudioLines,
  FileSearch,
  FileText,
  Mic,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const FEATURES = [
  {
    icon: Mic,
    title: "Cursor dictation",
    body: "Hit the hotkey, talk, and watch your words land exactly where your cursor is — code editor, email, chat, anywhere.",
    badge: "Dictation",
  },
  {
    icon: AudioLines,
    title: "System audio transcription",
    body: "Whatever your speakers play — a call, a lecture, a podcast — becomes text in real time. No integrations, no bots.",
    badge: "Transcription",
  },
  {
    icon: ShieldCheck,
    title: "Private by architecture",
    body: "No account, no telemetry, no upload path. The privacy is not a promise; it is how the software is built.",
    badge: "Privacy",
  },
  {
    icon: FileSearch,
    title: "Transcript library",
    body: "Every session is saved as markdown on your disk — searchable, exportable, and readable in any editor.",
    badge: "Storage",
  },
  {
    icon: Sparkles,
    title: "Streaming AI summaries",
    body: "Turn transcripts into summaries and action items using your own API key. Your key, your provider, your data.",
    badge: "Pro",
  },
  {
    icon: FileText,
    title: "SRT & markdown export",
    body: "Export clean subtitles for your videos or markdown notes for your vault — watermark-free on paid plans.",
    badge: "Export",
  },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Everything a voice engine should be
          </h2>
          <p className="mt-3 text-muted-foreground">
            Two modes, one promise: your words stay yours.
          </p>
        </div>

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body, badge }) => (
            <Card
              key={title}
              className="group border-border/70 bg-card/60 transition-colors hover:border-primary/40"
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/12 ring-1 ring-primary/25 transition-colors group-hover:bg-primary/20">
                    <Icon className="size-5 text-primary" />
                  </span>
                  <Badge variant="secondary" className="font-medium">
                    {badge}
                  </Badge>
                </div>
                <CardTitle className="mt-4 text-lg">{title}</CardTitle>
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

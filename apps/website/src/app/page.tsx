import type { Metadata } from "next";
import { Landing } from "@/components/site/landing";

export const metadata: Metadata = {
  metadataBase: new URL("https://talkitdown.dev"),
  title:
    "talkitdown — Offline dictation & transcription. 100% offline, CPU-only",
  description:
    "Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.",
  keywords: [
    "offline dictation",
    "offline speech to text",
    "local transcription",
    "private speech to text",
    "CPU transcription",
    "whisper alternative",
  ],
  openGraph: {
    title: "talkitdown — Your voice, both ways",
    description:
      "Dictate what you say. Transcribe what you hear. 100% offline, CPU-only, zero data collected.",
    type: "website",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "talkitdown — Your voice, both ways",
    description:
      "Dictate what you say. Transcribe what you hear. 100% offline, CPU-only, zero data collected.",
  },
  alternates: { canonical: "/", languages: { en: "/", es: "/es" } },
};

export default function Home() {
  return <Landing locale="en" />;
}

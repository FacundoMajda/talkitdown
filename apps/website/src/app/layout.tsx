import type { Metadata } from "next";
import { Geist_Mono, Manrope, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/components/site/theme-provider";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "talkitdown — Offline dictation & transcription. 100% offline, CPU-only",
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
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${manrope.variable} ${spaceGrotesk.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}

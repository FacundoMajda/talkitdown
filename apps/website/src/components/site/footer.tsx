import { AudioLines, Mail, ShieldCheck } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { GithubIcon } from "@/components/site/icons";

const COLUMNS: {
  title: string;
  links: { label: string; href: string; external?: boolean }[];
}[] = [
  {
    title: "Product",
    links: [
      { label: "Download", href: "#download" },
      { label: "Features", href: "#features" },
      { label: "Pricing", href: "#pricing" },
      { label: "How it works", href: "#how" },
    ],
  },
  {
    title: "Use cases",
    links: [
      { label: "Writers & coders", href: "#use-cases" },
      { label: "Meeting notes", href: "#use-cases" },
      { label: "Videos & podcasts", href: "#use-cases" },
      { label: "Private notes", href: "#use-cases" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Compare", href: "#compare" },
      { label: "FAQ", href: "#faq" },
      { label: "Privacy", href: "#privacy" },
      {
        label: "GitHub",
        href: "https://github.com/FacundoMajda/talkitdown",
        external: true,
      },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "#about" },
      { label: "Contact", href: "mailto:hello@talkitdown.dev" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border/60 bg-card/40">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid gap-12 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/30">
                <AudioLines className="size-4.5 text-primary" />
              </span>
              <span className="text-lg font-semibold tracking-tight">
                talkitdown
              </span>
            </div>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Your voice, both ways. Speak or hear — text appears. Dictation
              and transcription that never leave your machine.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {["100% offline", "CPU-only", "Zero data"].map((claim) => (
                <span
                  key={claim}
                  className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-xs font-medium text-muted-foreground"
                >
                  <ShieldCheck className="size-3 text-emerald-400" />
                  {claim}
                </span>
              ))}
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-sm font-semibold tracking-tight">
                {col.title}
              </h3>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      {...(link.external
                        ? { target: "_blank", rel: "noreferrer" }
                        : {})}
                      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <Separator className="my-10" />

        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <p className="text-sm text-muted-foreground">
            © 2026 talkitdown. Nothing leaves this machine.
          </p>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <a
              href="mailto:hello@talkitdown.dev"
              className="flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <Mail className="size-4" />
              hello@talkitdown.dev
            </a>
            <a
              href="https://github.com/FacundoMajda/talkitdown"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="transition-colors hover:text-foreground"
            >
              <GithubIcon className="size-4.5" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

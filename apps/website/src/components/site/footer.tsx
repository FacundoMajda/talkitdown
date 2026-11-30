"use client";

import { AudioLines, Mail, ShieldCheck } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { GithubIcon } from "@/components/site/icons";
import { useCopy } from "@/lib/i18n";

const RELEASES_URL = "https://github.com/FacundoMajda/talkitdown/releases";
const GITHUB_URL = "https://github.com/FacundoMajda/talkitdown";

const COLUMN_HREFS: string[][] = [
  [RELEASES_URL, "#product", "#pricing", "#how"],
  ["#use-cases", "#use-cases", "#use-cases", "#use-cases"],
  ["#compare", "#faq", "#privacy", GITHUB_URL],
  ["#about", "mailto:hello@talkitdown.dev"],
];

export function SiteFooter() {
  const copy = useCopy();
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid gap-12 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg border border-border bg-background">
                <AudioLines className="size-4.5 text-foreground" />
              </span>
              <span className="t-title text-sm text-foreground">
                talkitdown
              </span>
            </div>
            <p className="t-body mt-4 max-w-xs text-muted-foreground">
              {copy.footer.tagline}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {["100% offline", "CPU-only", "Zero data"].map((claim) => (
                <span
                  key={claim}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 t-meta text-muted-foreground"
                >
                  <ShieldCheck className="size-3 text-primary" />
                  {claim}
                </span>
              ))}
            </div>
          </div>

          {copy.footer.columns.map((col, colIndex) => (
            <div key={col.title}>
              <h3 className="t-label text-muted-foreground">{col.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((label, linkIndex) => {
                  const href = COLUMN_HREFS[colIndex]?.[linkIndex] ?? "#";
                  const external = href.startsWith("http");
                  return (
                    <li key={label}>
                      <a
                        href={href}
                        {...(external
                          ? { target: "_blank", rel: "noreferrer" }
                          : {})}
                        className="text-sm text-muted-foreground transition-colors hover:text-primary"
                      >
                        {label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <Separator className="my-10" />

        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <p className="t-meta text-muted-foreground">{copy.footer.rights}</p>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <a
              href="mailto:hello@talkitdown.dev"
              className="flex items-center gap-1.5 transition-colors hover:text-primary"
            >
              <Mail className="size-4" />
              hello@talkitdown.dev
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="transition-colors hover:text-primary"
            >
              <GithubIcon className="size-4.5" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

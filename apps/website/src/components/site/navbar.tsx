"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AudioLines, Download, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { GithubIcon } from "@/components/site/icons";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { useCopy, useLocale, type Locale } from "@/lib/i18n";

const RELEASES_URL = "https://github.com/FacundoMajda/talkitdown/releases";

function localeRoot(locale: Locale): string {
  return locale === "es" ? "/es" : "";
}

export function Wordmark() {
  const locale = useLocale();
  return (
    <Link href={localeRoot(locale) || "/"} className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-lg border border-border bg-card">
        <AudioLines className="size-4.5 text-foreground" />
      </span>
      <span className="t-title text-sm text-foreground">talkitdown</span>
    </Link>
  );
}

export function Navbar() {
  const copy = useCopy();
  const locale = useLocale();
  const pathname = usePathname();
  const [scrolled, setScrolled] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const other: Locale = locale === "es" ? "en" : "es";
  const switchHref =
    other === "es"
      ? `/es${pathname.replace(/^\/es/, "") || "/"}`
      : pathname.replace(/^\/es/, "") || "/";

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-all duration-300 ${
        scrolled
          ? "border-b border-border bg-background/95 backdrop-blur"
          : "border-b border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Wordmark />

        <nav className="hidden items-center gap-7 lg:flex">
          {copy.nav.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="t-label text-muted-foreground transition-colors hover:text-primary"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-5">
          <a
            href="https://github.com/FacundoMajda/talkitdown"
            target="_blank"
            rel="noreferrer"
            className="t-label hidden items-center gap-1.5 text-muted-foreground transition-colors hover:text-primary sm:inline-flex"
          >
            <GithubIcon className="size-3.5" />
            GitHub
          </a>
          <Link
            href={switchHref}
            className="t-label text-muted-foreground transition-colors hover:text-primary"
          >
            {other === "es" ? "ES" : "EN"}
          </Link>
          <ThemeToggle />
          <Button size="sm" className="h-9 rounded-lg px-4" asChild>
            <a href={RELEASES_URL} target="_blank" rel="noreferrer">
              <Download className="size-4" />
              {copy.nav.download}
            </a>
          </Button>

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild className="lg:hidden">
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72">
              <SheetHeader>
                <SheetTitle className="text-left">
                  <Wordmark />
                </SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4">
                {copy.nav.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    {link.label}
                  </a>
                ))}
                <Separator />
                <div className="flex items-center justify-between px-3 py-2">
                  <a
                    href="https://github.com/FacundoMajda/talkitdown"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
                  >
                    <GithubIcon className="size-4" />
                    GitHub
                  </a>
                  <ThemeToggle />
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

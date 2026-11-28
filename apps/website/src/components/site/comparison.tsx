"use client";

import { Check, X } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCopy, useLocale } from "@/lib/i18n";

export function Comparison() {
  const copy = useCopy();
  const locale = useLocale();
  const yes = locale === "es" ? "Sí" : "Yes";
  const no = locale === "es" ? "No" : "No";

  const isYes = (value: string) =>
    value === yes || value === (locale === "es" ? "Sí, por diseño" : "Yes, by design");
  const isNo = (value: string) =>
    value.startsWith(no) ||
    value === (locale === "es" ? "Un bot se une" : "Bot joins");

  return (
    <section
      id="compare"
      className="scroll-mt-20 border-b border-border bg-card py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.compare.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.compare.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.compare.title}
        </h2>

        <div className="overflow-x-auto border border-border bg-background">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="t-label w-[30%] text-muted-foreground">
                  {copy.compare.colFeature}
                </TableHead>
                <TableHead className="t-label bg-secondary text-foreground">
                  {copy.compare.colTid}
                </TableHead>
                <TableHead className="t-label text-muted-foreground">
                  {copy.compare.colCloud}
                </TableHead>
                <TableHead className="t-label text-muted-foreground">
                  {copy.compare.colDiy}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {copy.compare.rows.map((row) => (
                <TableRow key={row.feature}>
                  <TableCell className="font-medium text-foreground">
                    {row.feature}
                  </TableCell>
                  <TableCell className="bg-secondary/60">
                    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                      {isYes(row.tid) && (
                        <Check className="size-4 shrink-0 text-primary" />
                      )}
                      {row.tid}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                      {isNo(row.cloud) && (
                        <X className="size-4 shrink-0 text-red-500" />
                      )}
                      {row.cloud}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                      {isNo(row.diy) && (
                        <X className="size-4 shrink-0 text-red-500" />
                      )}
                      {row.diy}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <p className="t-meta mt-4 text-muted-foreground">
          {copy.compare.footnote}
        </p>
      </div>
    </section>
  );
}

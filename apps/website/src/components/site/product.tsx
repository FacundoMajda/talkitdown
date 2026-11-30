"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCopy } from "@/lib/i18n";

export function Product() {
  const copy = useCopy();
  const levels = [copy.product.core, copy.product.core, copy.product.support, copy.product.pro];

  return (
    <section id="product" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.product.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.product.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.product.title}
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          {copy.product.items.map((item, i) => (
            <div key={item.title} className="border border-border bg-card p-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="t-title text-sm text-foreground">{item.title}</h3>
                <span
                  className={`t-label px-1.5 py-0.5 ${
                    i < 2
                      ? "bg-primary text-primary-foreground"
                      : i === 3
                        ? "border border-border text-muted-foreground"
                        : "text-muted-foreground"
                  }`}
                >
                  {levels[i]}
                </span>
              </div>
              <p className="t-body mt-3 text-sm leading-relaxed text-muted-foreground">
                {item.body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-14">
          <h3 className="t-title mb-6 text-sm text-foreground">
            {copy.product.processingTitle}
          </h3>
          <div className="overflow-x-auto border border-border bg-background">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="t-label text-muted-foreground">
                    {copy.product.processingCols[0]}
                  </TableHead>
                  <TableHead className="t-label text-muted-foreground">
                    {copy.product.processingCols[1]}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {copy.product.processing.map((row) => (
                  <TableRow key={row.capability}>
                    <TableCell className="font-medium text-foreground">
                      {row.capability}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.processing}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="t-body mt-4 max-w-[70ch] text-sm text-muted-foreground">
            {copy.product.processingNote}
          </p>
        </div>
      </div>
    </section>
  );
}

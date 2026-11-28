"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useCopy } from "@/lib/i18n";

export function Faq() {
  const copy = useCopy();
  return (
    <section id="faq" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.faq.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.faq.meta}
          </p>
        </div>

        <div className="mx-auto max-w-3xl">
          <h2 className="t-display mb-12 text-balance text-[clamp(1.75rem,4vw,3rem)] text-foreground">
            {copy.faq.title}
          </h2>

          <Accordion type="single" collapsible>
            {copy.faq.items.map((item, i) => (
              <AccordionItem key={item.q} value={`item-${i}`}>
                <AccordionTrigger className="text-left">
                  <span className="t-title mr-3 text-xs text-primary">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="t-body font-medium text-foreground">
                    {item.q}
                  </span>
                </AccordionTrigger>
                <AccordionContent className="t-body text-muted-foreground">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
}

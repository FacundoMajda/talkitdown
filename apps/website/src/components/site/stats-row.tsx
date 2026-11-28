/*
 * A row of large mono figures with label + detail. The numbers are facts
 * about the product, not vanity counters, so they are static by design.
 */
export function StatsRow({
  items,
}: {
  items: { value: string; label: string; detail: string }[];
}) {
  return (
    <div className="grid gap-px sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ value, label, detail }, i) => (
        <div
          key={label}
          className={`flex flex-col gap-2 border-border py-8 pr-6 ${
            i > 0 ? "sm:border-l sm:pl-6" : ""
          } ${i >= 2 ? "max-sm:border-t" : ""}`}
        >
          <span className="font-mono text-3xl tabular-nums text-primary">
            {value}
          </span>
          <span className="t-label text-foreground">{label}</span>
          <span className="t-body text-sm text-muted-foreground">{detail}</span>
        </div>
      ))}
    </div>
  );
}

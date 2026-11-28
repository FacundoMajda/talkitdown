import { Check, X } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const ROWS: {
  feature: string;
  tid: string;
  cloud: string;
  diy: string;
}[] = [
  {
    feature: "100% offline, CPU-only",
    tid: "Yes",
    cloud: "No — requires internet",
    diy: "Depends on setup",
  },
  {
    feature: "System audio capture",
    tid: "Yes",
    cloud: "No",
    diy: "No",
  },
  {
    feature: "No bot joins your call",
    tid: "Yes",
    cloud: "Bot joins",
    diy: "N/A",
  },
  {
    feature: "Dictation + transcription",
    tid: "Both modes",
    cloud: "Usually one or the other",
    diy: "Usually one or the other",
  },
  {
    feature: "Keeps original audio on disk",
    tid: "Yes",
    cloud: "Depends on service",
    diy: "Depends on setup",
  },
  {
    feature: "Privacy — no upload",
    tid: "Yes, by design",
    cloud: "No — cloud processing",
    diy: "Yes, if fully local",
  },
  {
    feature: "Platforms",
    tid: "Win / Mac / Linux",
    cloud: "Web / mobile",
    diy: "Usually one OS",
  },
  {
    feature: "Setup time",
    tid: "Install and go",
    cloud: "Sign-up + subscription",
    diy: "Config, deps, models",
  },
];

function CellValue({ value }: { value: string }) {
  const isYes = value === "Yes" || value === "Yes, by design";
  const isNo = value.startsWith("No") || value === "Bot joins";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
      {isYes && <Check className="size-4 shrink-0 text-primary" />}
      {isNo && <X className="size-4 shrink-0 text-red-500" />}
      {value}
    </span>
  );
}

export function Comparison() {
  return (
    <section id="compare" className="scroll-mt-20 border-b border-border bg-card py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ Compare ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            vs cloud · vs diy
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          How talkitdown compares.
        </h2>

        <div className="overflow-x-auto border border-border bg-background">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="t-label w-[30%] text-muted-foreground">
                  Feature
                </TableHead>
                <TableHead className="t-label bg-secondary text-foreground">
                  talkitdown
                </TableHead>
                <TableHead className="t-label text-muted-foreground">
                  Cloud services
                </TableHead>
                <TableHead className="t-label text-muted-foreground">
                  DIY open-source
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROWS.map((row) => (
                <TableRow key={row.feature}>
                  <TableCell className="font-medium text-foreground">
                    {row.feature}
                  </TableCell>
                  <TableCell className="bg-secondary/60">
                    <CellValue value={row.tid} />
                  </TableCell>
                  <TableCell>
                    <CellValue value={row.cloud} />
                  </TableCell>
                  <TableCell>
                    <CellValue value={row.diy} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <p className="t-meta mt-4 text-muted-foreground">
          Cloud services include Otter.ai, Granola, Rev, etc. DIY includes
          Handy, Whisper-ui, Buzz, etc.
        </p>
      </div>
    </section>
  );
}

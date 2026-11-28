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

function CellValue({ value, highlight }: { value: string; highlight: boolean }) {
  const isYes = value === "Yes" || value === "Yes, by design";
  const isNo = value.startsWith("No") || value === "Bot joins";
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm ${
        highlight ? "font-medium text-foreground" : "text-muted-foreground"
      }`}
    >
      {isYes && <Check className="size-4 shrink-0 text-emerald-400" />}
      {isNo && <X className="size-4 shrink-0 text-rose-400/80" />}
      {value}
    </span>
  );
}

export function Comparison() {
  return (
    <section id="compare" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-5xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            How talkitdown compares
          </h2>
          <p className="mt-3 text-muted-foreground">
            Against cloud transcription services and roll-your-own open source
            setups.
          </p>
        </div>

        <div className="mt-12 overflow-x-auto rounded-xl border border-border/70">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[30%]">Feature</TableHead>
                <TableHead className="bg-primary/10 text-primary">
                  talkitdown
                </TableHead>
                <TableHead>Cloud services</TableHead>
                <TableHead>DIY open-source</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROWS.map((row) => (
                <TableRow key={row.feature}>
                  <TableCell className="font-medium">{row.feature}</TableCell>
                  <TableCell className="bg-primary/5">
                    <CellValue value={row.tid} highlight />
                  </TableCell>
                  <TableCell>
                    <CellValue value={row.cloud} highlight={false} />
                  </TableCell>
                  <TableCell>
                    <CellValue value={row.diy} highlight={false} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          Cloud services include Otter.ai, Granola, Rev, etc. DIY includes
          Handy, Whisper-ui, Buzz, etc.
        </p>
      </div>
    </section>
  );
}

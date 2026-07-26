import { cn } from "@/lib/utils";
import { useEngineStore } from "@/stores/useEngineStore";

const STATUS_COLOR: Record<string, string> = {
  Idle: "bg-muted-foreground",
  Listening: "bg-blue-500",
  Recording: "bg-red-500",
  Processing: "bg-amber-500",
  Error: "bg-destructive",
};

export function StatusIndicator() {
  const status = useEngineStore((s) => s.status);
  const errorMessage = useEngineStore((s) => s.errorMessage);

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground" title={errorMessage ?? undefined}>
      <span
        className={cn(
          "h-2.5 w-2.5 rounded-full",
          STATUS_COLOR[status] ?? "bg-muted-foreground",
          status === "Recording" && "animate-pulse",
        )}
      />
      <span>{status}</span>
    </div>
  );
}

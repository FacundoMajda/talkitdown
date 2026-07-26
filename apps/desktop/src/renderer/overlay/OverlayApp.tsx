import { useEngineEvents } from "@/hooks/useEngineEvents";
import { cn } from "@/lib/utils";
import { useEngineStore } from "@/stores/useEngineStore";

// Same store/hook as the main window, but this file is bundled into a
// separate renderer process (its own BrowserWindow), so it gets its own
// store instance — fed by the same engine event stream, which main.ts
// broadcasts to every window. No second engine child process involved.
const STATUS_COLOR: Record<string, string> = {
  Idle: "bg-muted-foreground",
  Listening: "bg-blue-500",
  Recording: "bg-red-500 animate-pulse",
  Processing: "bg-amber-500 animate-pulse",
  Error: "bg-destructive",
};

export function OverlayApp() {
  useEngineEvents();
  const status = useEngineStore((s) => s.status);
  const errorMessage = useEngineStore((s) => s.errorMessage);

  return (
    <div className="flex h-screen w-screen items-center gap-3 rounded-2xl border bg-background/95 px-5 py-4 shadow-lg">
      <span className={cn("h-3 w-3 shrink-0 rounded-full", STATUS_COLOR[status] ?? "bg-muted-foreground")} />
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{status}</span>
        {status === "Error" && errorMessage && (
          <span className="truncate text-xs text-muted-foreground">{errorMessage}</span>
        )}
      </div>
    </div>
  );
}

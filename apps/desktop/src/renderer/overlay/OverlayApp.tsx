import type { CSSProperties } from "react";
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
  // The overlay is a separate always-on-top window that exists specifically
  // to stay visible while the main window doesn't have focus -- so the
  // first-run model download (shown in the main window as ModelDownloadBanner)
  // needs its own mention here too. Without this, a user who's minimized the
  // main window during that download sees a plain "Idle" dot with no
  // explanation for why nothing is happening yet.
  const modelDownloading = useEngineStore((s) => s.modelDownloading);

  const label = modelDownloading ? "Preparing" : status;

  return (
    // The whole surface is the drag handle -- no buttons live on it today,
    // so there's no interactive element a `no-drag` region would need to
    // carve out. -webkit-app-region is the standard (Electron-recommended)
    // way to make a frameless BrowserWindow draggable from its own content.
    <div
      className="flex h-screen w-screen items-center gap-3 rounded-2xl bg-background/60 px-5 py-4 shadow-[0_8px_32px_rgba(0,0,0,0.28)] ring-1 ring-white/10 backdrop-blur-2xl"
      style={{ WebkitAppRegion: "drag" } as CSSProperties}
    >
      <span
        className={cn(
          "h-2.5 w-2.5 shrink-0 rounded-full",
          modelDownloading ? "animate-pulse bg-amber-500" : (STATUS_COLOR[status] ?? "bg-muted-foreground"),
        )}
      />
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{label}</span>
        {modelDownloading ? (
          <span className="truncate text-xs text-muted-foreground">Local speech model, first run only</span>
        ) : (
          status === "Error" &&
          errorMessage && <span className="truncate text-xs text-muted-foreground">{errorMessage}</span>
        )}
      </div>
    </div>
  );
}

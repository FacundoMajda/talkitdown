import { Loader2 } from "lucide-react";
import { useEngineStore } from "@/stores/useEngineStore";

/** Shown between the engine's ModelDownloading/ModelDownloaded events -- the
 * one-time ~670MB first-run model fetch, which otherwise looks like a
 * frozen "Starting..." with no explanation. Not dismissible (nothing to
 * dismiss into; the download runs regardless) and intentionally has no
 * percentage -- the engine doesn't report byte-level progress today. */
export function ModelDownloadBanner() {
  const downloading = useEngineStore((s) => s.modelDownloading);

  if (!downloading) return null;

  return (
    <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-center gap-2 bg-foreground/5 px-4 py-2 text-sm backdrop-blur-sm">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
      <span>Preparing your local speech engine — this happens once. Your audio stays on this device.</span>
    </div>
  );
}

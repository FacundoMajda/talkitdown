import { useEffect } from "react";
import { toast } from "sonner";
import { AppSidebar } from "@/components/AppSidebar";
import { DictationSurface } from "@/components/DictationSurface";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ModelDownloadBanner } from "@/components/ModelDownloadBanner";
import { SessionViewer } from "@/components/SessionViewer";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useEngineEvents } from "@/hooks/useEngineEvents";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { useViewerStore } from "@/stores/useViewerStore";
import { createLogger } from "../shared/logger";

const log = createLogger("App");

/** A collapsible icon rail on the left (shadcn's own
 * Sidebar primitives -- open state, persistence, and the Ctrl/Cmd+B shortcut
 * all live inside SidebarProvider), the dictation surface filling the rest.
 * History and Settings live in the rail as nav items but are still just
 * Sheets over this same content -- closing one returns to exactly what was
 * showing before, nothing to "navigate back" from. */
export function App() {
  useEngineEvents();
  const setSettings = useEngineStore((s) => s.setSettings);
  const setMode = useEngineStore((s) => s.setMode);
  const setSelectedDeviceIndex = useEngineStore((s) => s.setSelectedDeviceIndex);
  const setSelectedMicDeviceIndex = useEngineStore((s) => s.setSelectedMicDeviceIndex);
  const setTranscribeIncludeMic = useEngineStore((s) => s.setTranscribeIncludeMic);
  // SessionViewer mount toggle -- subscribe so re-renders when the user
  // opens a session. Must be a hook subscription (not getState()) or App
  // won't re-render when openedSessionId changes.
  const hasOpenSession = useViewerStore((s) => s.openedSessionId !== null);

  useEffect(() => {
    // Loaded once at startup (not only when the Settings dialog opens) so
    // settings-driven behavior -- like the dictation audio feedback cue --
    // works correctly from the very first recording, not just after the
    // user has opened Settings at least once. active_mode also seeds the
    // mode toggle here, so it starts in whatever mode the global hotkey and
    // overlay last agreed on, not always back to the store's own default.
    // transcribe_device_index/mic_device_index likewise seed the
    // remembered devices instead of always resetting to auto-detect on
    // every launch. transcribeIncludeMic seeds from the global default but
    // is a session-scoped override from here on (see the store's own doc).
    engineService
      .getSettings()
      .then((settings) => {
        setSettings(settings);
        setMode(settings.active_mode);
        setSelectedDeviceIndex(settings.transcribe_device_index);
        setSelectedMicDeviceIndex(settings.mic_device_index);
        setTranscribeIncludeMic(settings.transcribe_include_microphone);
      })
      .catch((err) => log.error("startup settings fetch failed", err));
  }, [setSettings, setMode, setSelectedDeviceIndex, setSelectedMicDeviceIndex, setTranscribeIncludeMic]);

  useEffect(() => {
    // The main process already detects an unclean previous exit and emits
    // this once on launch (see safeUpdateElectron.ts's bootSafeUpdate) --
    // until now nothing in the renderer ever subscribed, so the signal
    // reached the preload bridge and stopped there, completely invisible.
    return window.talkitdown.onUpdaterEvent((event) => {
      switch (event.type) {
        case "crash-detected":
          toast.info("Recovered from an unexpected shutdown");
          break;
        case "available":
          // autoDownload is on (Electron's own default, never overridden in
          // updater.ts) -- "downloaded" fires later and triggers the native
          // restart-now dialog. This is just an early, low-key heads-up.
          toast.info(`Update ${event.version} available, downloading...`);
          break;
        case "error":
          // Transient errors already retry silently with backoff (see
          // updater.ts's own retry loop) -- only a permanent one is worth
          // interrupting the user for, per updater.ts's own stated intent
          // ("the renderer wants to know so it can show a one-shot
          // diagnostic") that never actually had a renderer listener until
          // now.
          if (!event.transient) toast.error(`Update check failed: ${event.message}`);
          break;
        default:
          break;
      }
    });
  }, []);

  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-12 shrink-0 items-center gap-2 transition-[width,height] ease-linear">
            <div className="flex items-center gap-2 px-3">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
            </div>
          </header>
          <ErrorBanner />
          <ModelDownloadBanner />
          <DictationSurface />
        </SidebarInset>
      </SidebarProvider>
      {/* SessionViewer must be mounted OUTSIDE SidebarProvider to avoid
       * context nesting conflicts, AND only when needed to avoid the
       * React 19 + Radix Dialog "always-mounted Dialog causes infinite
       * render loop" bug (Portal + Dialog + nested Popover all conflict
       * when co-mounted unconditionally). */}
      {hasOpenSession && <SessionViewer />}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  );
}

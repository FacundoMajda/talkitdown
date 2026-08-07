import { useEffect, useState } from "react";
import { DictationSurface } from "@/components/DictationSurface";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ModelDownloadBanner } from "@/components/ModelDownloadBanner";
import { Sidebar } from "@/components/Sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useEngineEvents } from "@/hooks/useEngineEvents";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";

const SIDEBAR_COLLAPSED_KEY = "talkitdown:sidebarCollapsed";

/** Granola-style shell: a collapsible icon rail on the left, the dictation
 * surface filling the rest. History and Settings live in the rail as nav
 * items but are still just Sheets over this same content -- closing one
 * returns to exactly what was showing before, nothing to "navigate back"
 * from. */
export function App() {
  useEngineEvents();
  const setSettings = useEngineStore((s) => s.setSettings);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1",
  );

  useEffect(() => {
    // Loaded once at startup (not only when SettingsSheet opens) so
    // settings-driven behavior -- like the dictation audio feedback cue --
    // works correctly from the very first recording, not just after the
    // user has opened Settings at least once.
    void engineService.getSettings().then(setSettings);
  }, [setSettings]);

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? "1" : "0");
  }, [sidebarCollapsed]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((v) => !v)} />
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <ErrorBanner />
          <ModelDownloadBanner />
          <DictationSurface />
        </div>
        <Toaster position="bottom-center" />
      </div>
    </TooltipProvider>
  );
}

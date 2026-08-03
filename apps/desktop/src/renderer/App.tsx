import { DictationSurface } from "@/components/DictationSurface";
import { ErrorBanner } from "@/components/ErrorBanner";
import { HistorySheet } from "@/components/HistorySheet";
import { ModelDownloadBanner } from "@/components/ModelDownloadBanner";
import { SettingsSheet } from "@/components/SettingsSheet";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useEngineEvents } from "@/hooks/useEngineEvents";

/** One continuous surface, no tabs and no page labels. History and Settings
 * are each just a quiet corner icon that slides a Sheet over the same
 * screen -- closing it returns to exactly what was showing before, nothing
 * to "navigate back" from. */
export function App() {
  useEngineEvents();

  return (
    <TooltipProvider delayDuration={300}>
      <div className="relative flex h-screen flex-col overflow-hidden bg-background text-foreground">
        <ErrorBanner />
        <ModelDownloadBanner />
        <div className="absolute top-4 right-4 z-10 flex items-center gap-1">
          <HistorySheet />
          <SettingsSheet />
        </div>
        <DictationSurface />
        <Toaster position="bottom-center" />
      </div>
    </TooltipProvider>
  );
}

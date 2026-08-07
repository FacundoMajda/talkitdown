import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useEngineStore } from "@/stores/useEngineStore";

// Most Error events here are the injection-blocked-by-UIPI warning, which
// fires again on every dictated line while the target window stays
// elevated -- a real beta-tester report: it never went away on its own
// after switching apps, only a manual Dismiss click cleared it. A fixed
// auto-dismiss matches how every other transient status in this app
// already behaves (the sonner toasts); it's on a timer, not tied to "the
// problem resolved", so a still-elevated window just gets a fresh banner
// on the next line rather than one stuck banner forever.
const AUTO_DISMISS_MS = 8000;

/** Dismissible banner for engine `Error` events (see useEngineStore's errorMessage). */
export function ErrorBanner() {
  const errorMessage = useEngineStore((s) => s.errorMessage);
  const errorSessionId = useEngineStore((s) => s.errorSessionId);
  const clearError = useEngineStore((s) => s.clearError);

  useEffect(() => {
    if (!errorMessage) return;
    const t = setTimeout(clearError, AUTO_DISMISS_MS);
    return () => clearTimeout(t);
    // Re-armed on `errorMessage` itself, not just its presence -- a new,
    // different error while one is already showing should get its own
    // full countdown rather than inheriting whatever's left of the old one.
  }, [errorMessage, clearError]);

  if (!errorMessage) return null;

  return (
    <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-destructive/10 px-4 py-2 text-sm text-destructive backdrop-blur-sm">
      <span className="truncate">
        {errorMessage}
        {errorSessionId && (
          <span className="ml-2 font-mono text-xs text-destructive/70">({errorSessionId})</span>
        )}
      </span>
      <Button variant="ghost" size="sm" onClick={clearError}>
        Dismiss
      </Button>
    </div>
  );
}

import { Button } from "@/components/ui/button";
import { useEngineStore } from "@/stores/useEngineStore";

/** Dismissible banner for engine `Error` events (see useEngineStore's errorMessage). */
export function ErrorBanner() {
  const errorMessage = useEngineStore((s) => s.errorMessage);
  const errorSessionId = useEngineStore((s) => s.errorSessionId);
  const clearError = useEngineStore((s) => s.clearError);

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

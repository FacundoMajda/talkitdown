import { Button } from "@/components/ui/button";
import { useEngineStore } from "@/stores/useEngineStore";

/** Dismissible banner for engine `Error` events (see useEngineStore's errorMessage). */
export function ErrorBanner() {
  const errorMessage = useEngineStore((s) => s.errorMessage);
  const clearError = useEngineStore((s) => s.clearError);

  if (!errorMessage) return null;

  return (
    <div className="flex items-center justify-between gap-3 border-b bg-destructive/10 px-4 py-2 text-sm text-destructive">
      <span className="truncate">{errorMessage}</span>
      <Button variant="ghost" size="sm" onClick={clearError}>
        Dismiss
      </Button>
    </div>
  );
}

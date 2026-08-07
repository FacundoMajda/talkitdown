import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { createLogger } from "../../shared/logger";

const log = createLogger("ErrorBoundary");

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** React unmounts the ENTIRE tree on an uncaught render error with no
 * boundary in place -- one bad component (a malformed engine reply, a bug
 * we haven't found yet) otherwise takes the whole window down to a blank,
 * background-colored rectangle with zero indication anything went wrong.
 * This is the one thing standing between "some future bug" and that. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    log.error("render crash caught at the app boundary", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-sm font-medium text-foreground">Something went wrong.</p>
        <p className="max-w-sm text-xs text-muted-foreground">{this.state.error.message}</p>
        <Button size="sm" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
}

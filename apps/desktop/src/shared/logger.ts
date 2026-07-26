// Unified logger — replaces ad-hoc console.log/console.error calls across
// main and renderer with a consistent {timestamp, level, context} shape.
// No new dependency: still backed by console under the hood (same as
// Python's logging module ultimately writes to a stream), but every call
// site goes through this one interface instead of bare console.* calls.
type LogLevel = "debug" | "info" | "warn" | "error";

function emit(level: LogLevel, context: string, message: string, ...details: unknown[]): void {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] [${context}] ${message}`;
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  sink(line, ...details);
}

export interface Logger {
  debug: (message: string, ...details: unknown[]) => void;
  info: (message: string, ...details: unknown[]) => void;
  warn: (message: string, ...details: unknown[]) => void;
  error: (message: string, ...details: unknown[]) => void;
}

export function createLogger(context: string): Logger {
  return {
    debug: (message, ...details) => emit("debug", context, message, ...details),
    info: (message, ...details) => emit("info", context, message, ...details),
    warn: (message, ...details) => emit("warn", context, message, ...details),
    error: (message, ...details) => emit("error", context, message, ...details),
  };
}

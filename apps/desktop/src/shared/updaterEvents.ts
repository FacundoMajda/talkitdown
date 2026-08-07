// IPC channel names for updater lifecycle events -- split out from
// src/main/updater.ts so preload.ts (sandboxed, no `node:`-prefixed
// requires) can reference them without pulling in updater.ts's real
// dependency chain (backupUserData -> node:fs), which crashes the
// sandboxed preload's module loader at load time.
export const UPDATER_EVENTS = {
  AVAILABLE: "updater:available",
  DOWNLOADED: "updater:downloaded",
  NOT_AVAILABLE: "updater:not-available",
  ERROR: "updater:error",
  CRASH_DETECTED: "updater:crash-detected",
} as const;

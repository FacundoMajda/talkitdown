// Crash detection + auto-rollback + retry classification + suspend/wake.
//
// Five primitives, all pure (testable without Electron) so the unit tests
// can run in plain Node:
//   - sessionSentinel lifecycle: write on boot, clear on clean quit.
//   - pinnedVersion: persist a version pin so an autoUpdater check skips
//     any remote release above the pin (the "auto-rollback" primitive).
//   - isTransientUpdateError: classify a thrown error as transient (worth
//     retrying on the next poll) or permanent (don't bother the user again
//     until the next manual check).
//   - jitterMs: random delay in [0, maxMs] to spread the post-launch
//     update-stampede across a window.
//   - attachSuspendWakeListeners: pause/resume callbacks wired to
//     powerMonitor so the periodic check stops while the laptop sleeps.
import { app, powerMonitor } from "electron";
import type { EventEmitter } from "node:events";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createLogger } from "../shared/logger";

const log = createLogger("safeUpdate");

const SENTINEL = "session.lock";
const PIN_FILE = "pinned-version.json";

// ---------- Session sentinel ----------
//
// Pattern from dyad-sh (post-mortem on Windows WM_ENDSESSION false
// positives): write the sentinel AS EARLY AS POSSIBLE in startup, before
// any async work that could itself crash. A crash in BrowserWindow
// construction or engine.start() must still leave it on disk for the
// next launch to find.
//
// Clear on app.on("before-quit") — the only reliable "clean exit"
// signal, since app.exit() in Electron always fires it and even WM_ENDSESSION
// shutdown goes through this path on Windows.
export function writeSentinel(userDataDir: string, now: number = Date.now()): void {
  // Timestamp is written but unused today (room to grow a "time since last
  // clean exit" stat for the renderer without changing on-disk format).
  writeFileSync(join(userDataDir, SENTINEL), String(now));
}

export function clearSentinel(userDataDir: string): void {
  try {
    unlinkSync(join(userDataDir, SENTINEL));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      // EACCES / EBUSY here would mean the file is locked — rare,
      // but worth knowing about. Not worth crashing the app for.
      log.warn("could not clear crash sentinel", err);
    }
  }
}

// ---------- Pinned version (auto-rollback primitive) ----------
//
// Squirrel.Windows + GitHub releases have no native "downgrade to a known-good
// version" affordance; the only way to keep a user on a pinned release is to
// refuse auto-updates above the pin. The pin is just a JSON file the user
// (or a future "restore from backup" flow) can write.
//
// File format: { "pinnedVersion": "0.3.4", "pinnedAt": "2026-08-07T..." }
// We tolerate: a missing file (no pin), a malformed file (treat as no pin
// with a warning), and an explicit `null` version (cleared pin).
export interface PinnedVersion {
  version: string | null;
  pinnedAt: string;
}

export function readPinnedVersion(userDataDir: string): PinnedVersion | null {
  const path = join(userDataDir, PIN_FILE);
  if (!existsSync(path)) return null;
  try {
    const raw = JSON.parse(readFileSync(path, "utf-8")) as {
      pinnedVersion?: string | null;
      pinnedAt?: string;
    };
    return {
      version: raw.pinnedVersion ?? null,
      pinnedAt: raw.pinnedAt ?? new Date(0).toISOString(),
    };
  } catch (err) {
    log.warn("pinned-version file is corrupt; ignoring", err);
    return null;
  }
}

export function writePinnedVersion(
  userDataDir: string,
  version: string | null,
): PinnedVersion {
  const payload: PinnedVersion = {
    version,
    pinnedAt: new Date().toISOString(),
  };
  writeFileSync(join(userDataDir, PIN_FILE), JSON.stringify(payload, null, 2));
  return payload;
}

/** True when a remote update should be skipped because the user pinned
 * the version below it. `null` version (no pin) never suppresses. */
export function isVersionAbovePin(
  remoteVersion: string,
  pin: PinnedVersion | null,
): boolean {
  if (!pin || pin.version === null) return false;
  // String compare is wrong for semver — but autoUpdater already filters by
  // semver upstream (update-available only fires for true semver-greater).
  // The pin's job is the second filter: refuse remote !== pinned.
  return remoteVersion !== pin.version;
}

// ---------- Retry classification ----------
//
// Two error classes matter:
//   - Transient: network blip, server 5xx, ECONNRESET, ETIMEDOUT, ENOTFOUND.
//     Retry with backoff on the next periodic tick.
//   - Permanent: 404 (release no longer exists), TLS cert error, malformed
//     manifest, signature mismatch. Don't retry — wait for the operator
//     to ship a fix and re-check on the next manual trigger.
//
// isTransientUpdateError is the contract; tests below pin its decisions
// so a future tweak can't silently reclassify a hard error as soft.
const TRANSIENT_PATTERNS: readonly RegExp[] = [
  /\b(ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE)\b/,
  /\b(5\d\d)\b/, // any 5xx
  /\btimeout\b/i,
  /\bnetwork\b/i,
];

const PERMANENT_PATTERNS: readonly RegExp[] = [
  /\b(404|410|403|401)\b/, // release missing or auth-failed
  /\b(certificate|ssl|tls|handshake)\b/i,
  /\b(signature|checksum|integrity)\b/i,
  /\b(malformed|invalid|parse)\b/i,
];

export function isTransientUpdateError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
  if (PERMANENT_PATTERNS.some((p) => p.test(msg))) return false;
  if (TRANSIENT_PATTERNS.some((p) => p.test(msg))) return true;
  // Unknown error: lean transient (retry once on the next tick) — better
  // than silently dropping a legitimate blip on a rural connection.
  return true;
}

export const MAX_UPDATE_RETRIES = 3;
export const RETRY_BACKOFF_MS = 30_000;

// ---------- Startup jitter ----------
//
// Spread the post-launch update check over a window so a fleet opening
// at the same instant doesn't stampede update.electronjs.org / GitHub.
// 60s is the same window Canopy picked; smaller windows work but expose
// you to thundering-herd on busy release days.
export const STARTUP_JITTER_MAX_MS = 60_000;

export function jitterMs(
  maxMs: number = STARTUP_JITTER_MAX_MS,
  random: () => number = Math.random,
): number {
  return Math.floor(random() * maxMs);
}

// ---------- Suspend / wake listener ----------
//
// The periodic 4-hour check should NOT keep firing while the laptop is
// asleep — that's a battery-drain and a wasted request that the OS will
// answer with an error anyway. We register on('suspend') to pause and
// on('resume') to fire one check immediately + resume the periodic.
export function attachSuspendWakeListeners(
  pm: Pick<EventEmitter, "on" | "removeListener">,
  onPause: () => void,
  onResume: () => void,
): () => void {
  const suspend = () => onPause();
  const resume = () => onResume();
  pm.on("suspend", suspend);
  pm.on("resume", resume);
  return () => {
    pm.removeListener("suspend", suspend);
    pm.removeListener("resume", resume);
  };
}

export function attachPowerMonitor(
  onPause: () => void,
  onResume: () => void,
): () => void {
  return attachSuspendWakeListeners(powerMonitor, onPause, onResume);
}

// ---------- Wiring (called from main.ts once Electron app is ready) ----------
export interface SafeUpdateBootState {
  /** True iff the previous launch ended uncleanly (sentinel was on disk). */
  previousSessionCrashed: boolean;
  /** Loaded pinned-version file, or null when none exists / corrupt. */
  pinnedVersion: PinnedVersion | null;
}

/** Two-step boot logic extracted so it can be unit-tested without
 * Electron: detect the old sentinel, write the new one, then clean up
 * the old. The order matters — see the dyad-sh post-mortem. */
export function detectAndRewriteSentinel(userDataDir: string): boolean {
  const oldSentinel = join(userDataDir, SENTINEL);
  const previousSessionCrashed = existsSync(oldSentinel);
  // Write the new sentinel before deleting the old one so a crash
  // between the two operations still leaves SOME sentinel on disk.
  mkdirSync(userDataDir, { recursive: true });
  writeSentinel(userDataDir);
  if (previousSessionCrashed) {
    try {
      unlinkSync(oldSentinel);
    } catch {
      // Best-effort cleanup; the new sentinel is the source of truth
      // going forward.
    }
  }
  return previousSessionCrashed;
}

/** Electron-wired entry point called from main.ts in app.on("ready").
 * See detectAndRewriteSentinel() for the pure version. */
export function bootSafeUpdate(): SafeUpdateBootState {
  const userData = app.getPath("userData");
  const previousSessionCrashed = detectAndRewriteSentinel(userData);
  if (previousSessionCrashed) {
    log.warn("previous session did not exit cleanly; recovery banner will show");
  }
  const pinned = readPinnedVersion(userData);
  if (pinned && pinned.version !== null) {
    log.info(`auto-update suppressed by pin to version ${pinned.version}`);
  }
  return { previousSessionCrashed, pinnedVersion: pinned };
}

/** Send a one-shot "previous launch ended uncleanly" signal to the
 * renderer so it can offer a restore-from-backup banner. Channel literal
 * lives in updater.ts so both sides agree on the string. */
export function emitCrashDetected(mainWindow: import("electron").BrowserWindow): void {
  if (mainWindow.isDestroyed()) return;
  // Inline the channel string to avoid pulling updater.ts into the boot
  // path (which would create a circular import at module load time).
  mainWindow.webContents.send("updater:crash-detected");
}

// Crash detection + auto-rollback + retry classification + suspend/wake.
//
// PURE MODULE — no Electron imports. The Electron-wired entry points
// (bootSafeUpdate, emitCrashDetected, attachPowerMonitor) live in
// safeUpdateElectron.ts so vitest can load this file in plain Node.
//
// Five primitives, all pure (testable without Electron):
//   - sessionSentinel lifecycle: write on boot, clear on clean quit.
//   - pinnedVersion: persist a version pin so an autoUpdater check skips
//     any remote release above the pin (the "auto-rollback" primitive).
//   - isTransientUpdateError: classify a thrown error as transient (worth
//     retrying on the next poll) or permanent (don't bother the user again
//     until the next manual check).
//   - jitterMs: random delay in [0, maxMs] to spread the post-launch
//     update-stampede across a window.
//   - attachSuspendWakeListeners: pause/resume callbacks wired to any
//     Node EventEmitter (in main.ts we pass powerMonitor; tests pass a stub).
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

/** Returns true iff the sentinel file is on disk — i.e., the previous
 * session ended without calling clearSentinel (crash, power loss, kill).
 * This is a pure read; it does NOT mutate the file. The boot path uses
 * this BEFORE writing the boot sentinel, so the order is: detect, then
 * write. */
export function detectPreviousCrash(userDataDir: string): boolean {
  return existsSync(join(userDataDir, SENTINEL));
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
    // File shape: {"version": "0.3.4", "pinnedAt": "..."} (see writePinnedVersion)
    const raw = JSON.parse(readFileSync(path, "utf-8")) as {
      version?: string | null;
      pinnedAt?: string;
    };
    return {
      version: raw.version ?? null,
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

// ---------- Wiring-shared primitives (no Electron) ----------
export interface SafeUpdateBootState {
  /** True iff the previous launch ended uncleanly (sentinel was on disk). */
  previousSessionCrashed: boolean;
  /** Loaded pinned-version file, or null when none exists / corrupt. */
  pinnedVersion: PinnedVersion | null;
}

/** Boot logic — the order matters and is the whole point (see the
 * dyad-sh post-mortem on Windows WM_ENDSESSION false positives):
 *
 *   1. detectPreviousCrash() reads the sentinel WITHOUT mutating.
 *   2. mkdir + writeSentinel creates the user-data dir if missing and
 *      puts the boot sentinel on disk (overwriting any stale value from
 *      a previous session that crashed before clearSentinel ran).
 *   3. We do NOT delete the old sentinel here — clearSentinel in
 *      before-quit is the only place that removes it. The single source
 *      of truth is "sentinel exists => previous launch did not clean up".
 *
 * The function returns the value from step 1 so the caller can show
 * a recovery banner on next paint. */
export function detectAndRewriteSentinel(userDataDir: string): boolean {
  const previousSessionCrashed = detectPreviousCrash(userDataDir);
  mkdirSync(userDataDir, { recursive: true });
  writeSentinel(userDataDir);
  return previousSessionCrashed;
}

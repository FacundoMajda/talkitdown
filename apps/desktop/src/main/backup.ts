// Pre-update backup of user-owned state.
//
// Copies a small, deterministic set of files (SQLite session index + WAL
// companions, settings, overlay position) into a timestamped dir under the
// user's home, so a future update that breaks the schema (or any other
// mishap during install) can be reverted to a known-good state.
//
// Why a separate file copy rather than `git`-style history: a single
// timestamped snapshot per update is enough — losing one update's worth of
// session changes is acceptable, losing the entire `sessions/` because of a
// botched migration is not. SQLite's WAL mode makes this safe: copying the
// .db + .db-wal + .db-shm trio together is consistent for any future open
// (SQLite will replay the WAL on next connect).
//
// Intentionally NOT backed up: the ASR model cache (`huggingface/`, multi-GB).
// It is rebuildable from the upstream repo on next launch — slower, but
// cheaper than doubling the disk footprint of every user just to be paranoid.
import { app } from "electron";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { createLogger } from "../shared/logger";

const log = createLogger("backup");

// Relative to userData. Order matters: the SQLite trio (db + WAL + SHM)
// must travel together or the backup is useless.
const BACKUP_TARGETS = [
  "sessions/index.db",
  "sessions/index.db-wal",
  "sessions/index.db-shm",
  "settings.json",
  "overlay-position.json",
] as const;

export interface BackupResult {
  /** Absolute path to the new backup directory. */
  dir: string;
  /** Files that were actually copied (subset of BACKUP_TARGETS that existed). */
  files: string[];
}

/** Renderer-facing summary of an existing backup. Same shape as the
 * one BackupResult returns, minus `files` (the renderer doesn't need
 * the per-file detail — it shows a list of timestamps). */
export interface BackupSummary {
  dir: string;
  timestamp: string;
}

/** Pure core of backupUserData — takes the paths it needs as arguments so
 * it can be unit-tested without spinning up an Electron app context. */
export function performBackup(
  userDataDir: string,
  backupRootDir: string,
  maxBackups: number,
  now: Date = new Date(),
): BackupResult {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const dir = join(backupRootDir, stamp);
  mkdirSync(dir, { recursive: true });

  const copied: string[] = [];
  for (const rel of BACKUP_TARGETS) {
    const src = join(userDataDir, rel);
    if (!existsSync(src)) continue;
    try {
      copyFileSync(src, join(dir, rel.replaceAll("/", "_")));
      copied.push(rel);
    } catch (err) {
      // A backup that can't copy one file shouldn't kill the rest — log and
      // continue. The most common cause is the SQLite WAL files being briefly
      // held by another process; missing one is recoverable (next open
      // rebuilds from .db).
      log.warn(`could not backup ${rel}`, err);
    }
  }
  log.info(`backup written to ${dir} (${copied.length} files)`);

  pruneOldBackups(backupRootDir, maxBackups);
  return { dir, files: copied };
}

/** Create a fresh timestamped backup, prune anything older than MAX_BACKUPS,
 * and return what was done. Synchronous — SQLite WAL copy semantics require
 * a stable view of the files, and we're called from `update-downloaded`
 * right before the app exits to install. */
export function backupUserData(): BackupResult {
  return performBackup(
    app.getPath("userData"),
    join(app.getPath("home"), ".talkitdown-backups"),
    5,
  );
}

/** Keep at most `maxBackups` timestamped dirs, oldest first. */
function pruneOldBackups(backupRootDir: string, maxBackups: number): void {
  if (!existsSync(backupRootDir)) return;
  let entries: { name: string; mtime: number }[];
  try {
    entries = readdirSync(backupRootDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => ({
        name: e.name,
        mtime: statSync(join(backupRootDir, e.name)).mtimeMs,
      }))
      .sort((a, b) => a.mtime - b.mtime);
  } catch (err) {
    log.warn("could not list backups for pruning", err);
    return;
  }
  const toRemove = entries.slice(0, Math.max(0, entries.length - maxBackups));
  for (const entry of toRemove) {
    try {
      rmSync(join(backupRootDir, entry.name), { recursive: true, force: true });
      log.info(`pruned old backup ${entry.name}`);
    } catch (err) {
      log.warn(`could not prune backup ${entry.name}`, err);
    }
  }
}

/** Return existing backups newest-first, for UI ("restore from backup…"). */
export function listBackups(): BackupSummary[] {
  const backupRootDir = join(app.getPath("home"), ".talkitdown-backups");
  if (!existsSync(backupRootDir)) return [];
  try {
    return readdirSync(backupRootDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => ({
        dir: join(backupRootDir, e.name),
        timestamp: e.name,
      }))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } catch (err) {
    log.warn("could not list backups", err);
    return [];
  }
}

import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { performBackup } from "./backup";

describe("performBackup (pure core, no Electron)", () => {
  let userData: string;
  let backupRoot: string;
  let workdir: string;

  beforeEach(() => {
    workdir = mkdtempSync(join(tmpdir(), "talkitdown-backup-test-"));
    userData = join(workdir, "userData");
    backupRoot = join(workdir, "backups");
    mkdirSync(userData, { recursive: true });
    writeFileSync(join(userData, "settings.json"), '{"x":1}');
    mkdirSync(join(userData, "sessions"), { recursive: true });
    writeFileSync(join(userData, "sessions", "index.db"), "sqlite-bytes");
    writeFileSync(join(userData, "overlay-position.json"), '{"x":0,"y":0}');
  });

  afterEach(() => {
    rmSync(workdir, { recursive: true, force: true });
  });

  it("copies every target file that exists and reports what it copied", () => {
    const result = performBackup(userData, backupRoot, 5, new Date("2026-01-02T03:04:05.000Z"));
    expect(result.files).toEqual([
      "sessions/index.db",
      "settings.json",
      "overlay-position.json",
    ]);
    // SQLite WAL companions didn't exist on disk → not copied, not in result.
    expect(result.dir).toMatch(/2026-01-02T03-04-05-000Z$/);
    expect(existsSync(join(result.dir, "sessions_index.db"))).toBe(true);
    expect(existsSync(join(result.dir, "settings.json"))).toBe(true);
    expect(existsSync(join(result.dir, "overlay-position.json"))).toBe(true);
  });

  it("flattens subdirectory paths in the backup filename (sessions/index.db -> sessions_index.db)", () => {
    const result = performBackup(userData, backupRoot, 5);
    // The flatten is what keeps multiple targets from clobbering each other
    // (sessions/index.db and a hypothetical settings/sessions.json would
    // both want to be named sessions.json otherwise).
    expect(existsSync(join(result.dir, "sessions_index.db"))).toBe(true);
    expect(existsSync(join(result.dir, "sessions_index.db-wal"))).toBe(false);
  });

  it("also copies SQLite WAL companions when present (replay-safe trio)", () => {
    writeFileSync(join(userData, "sessions", "index.db-wal"), "wal-bytes");
    writeFileSync(join(userData, "sessions", "index.db-shm"), "shm-bytes");
    const result = performBackup(userData, backupRoot, 5);
    expect(result.files).toContain("sessions/index.db-wal");
    expect(result.files).toContain("sessions/index.db-shm");
  });

  it("prunes the oldest backup once the count exceeds maxBackups", () => {
    performBackup(userData, backupRoot, 2, new Date("2026-01-01T00:00:00.000Z"));
    performBackup(userData, backupRoot, 2, new Date("2026-01-02T00:00:00.000Z"));
    performBackup(userData, backupRoot, 2, new Date("2026-01-03T00:00:00.000Z"));
    const remaining = readdirSync(backupRoot).sort();
    expect(remaining).toHaveLength(2);
    // Oldest (2026-01-01) pruned; newest two kept.
    expect(remaining[0]).toMatch(/2026-01-02/);
    expect(remaining[1]).toMatch(/2026-01-03/);
  });

  it("does not throw when target files are missing — partial backup is still useful", () => {
    rmSync(join(userData, "sessions"), { recursive: true, force: true });
    rmSync(join(userData, "settings.json"), { force: true });
    const result = performBackup(userData, backupRoot, 5);
    expect(result.files).toEqual(["overlay-position.json"]);
    expect(existsSync(result.dir)).toBe(true);
  });

  it("creates the backup root if it does not yet exist", () => {
    expect(existsSync(backupRoot)).toBe(false);
    performBackup(userData, backupRoot, 5);
    expect(statSync(backupRoot).isDirectory()).toBe(true);
  });
});

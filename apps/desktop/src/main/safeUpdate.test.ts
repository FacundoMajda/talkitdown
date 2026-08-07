import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  attachSuspendWakeListeners,
  clearSentinel,
  detectAndRewriteSentinel,
  detectPreviousCrash,
  isTransientUpdateError,
  isVersionAbovePin,
  jitterMs,
  MAX_UPDATE_RETRIES,
  readPinnedVersion,
  STARTUP_JITTER_MAX_MS,
  writePinnedVersion,
  writeSentinel,
} from "./safeUpdate";

describe("session sentinel lifecycle (pure)", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "talkitdown-safeupdate-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("detectPreviousCrash returns false on a fresh dir", () => {
    expect(detectPreviousCrash(dir)).toBe(false);
  });

  it("writeSentinel makes detectPreviousCrash true", () => {
    writeSentinel(dir);
    expect(detectPreviousCrash(dir)).toBe(true);
  });

  it("clearSentinel removes the file silently (including ENOENT)", () => {
    expect(() => clearSentinel(dir)).not.toThrow();
    writeSentinel(dir);
    expect(detectPreviousCrash(dir)).toBe(true);
    clearSentinel(dir);
    expect(detectPreviousCrash(dir)).toBe(false);
    // Idempotent — second clear must not throw.
    expect(() => clearSentinel(dir)).not.toThrow();
  });

  it("detectAndRewriteSentinel reports the OLD state and replaces it", () => {
    // No prior sentinel: previousSessionCrashed must be false. After
    // the call, the NEW sentinel is on disk (so the next launch sees a
    // clean session, not a false-positive crash).
    expect(detectAndRewriteSentinel(dir)).toBe(false);
    expect(detectPreviousCrash(dir)).toBe(true);

    // With a pre-existing sentinel (simulating a crash in the previous
    // session): the function must report true AND the new sentinel must
    // be on disk for the next launch's clear-on-clean-quit lifecycle.
    writeSentinel(dir, 1); // timestamp 1 — overwritten below
    expect(detectAndRewriteSentinel(dir)).toBe(true);
    expect(detectPreviousCrash(dir)).toBe(true);
  });
});

describe("pinned version (auto-rollback)", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "talkitdown-safeupdate-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("readPinnedVersion returns null on a fresh dir", () => {
    expect(readPinnedVersion(dir)).toBeNull();
  });

  it("writePinnedVersion round-trips through readPinnedVersion", () => {
    const written = writePinnedVersion(dir, "0.3.4");
    expect(written.version).toBe("0.3.4");
    expect(typeof written.pinnedAt).toBe("string");
    expect(readPinnedVersion(dir)).toEqual(written);
  });

  it("writePinnedVersion(null) clears the pin", () => {
    writePinnedVersion(dir, "0.3.4");
    const cleared = writePinnedVersion(dir, null);
    expect(cleared.version).toBeNull();
    // File still exists but with null version — explicit "I cleared it"
    // is different from "I never pinned it" (null return from read).
    const read = readPinnedVersion(dir);
    expect(read?.version).toBeNull();
  });

  it("readPinnedVersion treats a corrupt file as null (with a warning)", () => {
    writeFileSync(join(dir, "pinned-version.json"), "{ not json");
    expect(readPinnedVersion(dir)).toBeNull();
  });

  it("isVersionAbovePin: pin=0.3.4, remote=0.3.5 -> above", () => {
    const pin = writePinnedVersion(dir, "0.3.4");
    expect(isVersionAbovePin("0.3.5", pin)).toBe(true);
  });

  it("isVersionAbovePin: pin=0.3.4, remote=0.3.4 -> NOT above (same version is allowed)", () => {
    // The pin's semantics are "stay here" — equal versions don't trigger
    // an update because Squirrel.Windows filters by semver upstream.
    const pin = writePinnedVersion(dir, "0.3.4");
    expect(isVersionAbovePin("0.3.4", pin)).toBe(false);
  });

  it("isVersionAbovePin: no pin -> never above", () => {
    expect(isVersionAbovePin("0.3.5", null)).toBe(false);
  });

  it("isVersionAbovePin: explicit null pin (cleared) -> never above", () => {
    writePinnedVersion(dir, null);
    const pin = readPinnedVersion(dir);
    expect(isVersionAbovePin("0.3.5", pin)).toBe(false);
  });
});

describe("isTransientUpdateError classification", () => {
  it("treats ECONNRESET as transient", () => {
    expect(isTransientUpdateError(new Error("read ECONNRESET"))).toBe(true);
  });

  it("treats ETIMEDOUT as transient", () => {
    expect(isTransientUpdateError(new Error("connect ETIMEDOUT"))).toBe(true);
  });

  it("treats 5xx as transient", () => {
    expect(isTransientUpdateError(new Error("HTTP 503 Service Unavailable"))).toBe(true);
  });

  it("treats 404 as permanent (release vanished)", () => {
    expect(isTransientUpdateError(new Error("404 Not Found"))).toBe(false);
  });

  it("treats 403 as permanent (auth-failed)", () => {
    expect(isTransientUpdateError(new Error("403 Forbidden"))).toBe(false);
  });

  it("treats TLS / certificate errors as permanent", () => {
    expect(
      isTransientUpdateError(new Error("TLS handshake failed: certificate verify failed")),
    ).toBe(false);
  });

  it("treats signature/checksum errors as permanent", () => {
    expect(
      isTransientUpdateError(new Error("signature mismatch: expected SHA-512")),
    ).toBe(false);
  });

  it("treats malformed-response errors as permanent", () => {
    expect(isTransientUpdateError(new Error("malformed JSON in manifest"))).toBe(false);
  });

  it("defaults to transient on unknown error (better to retry once)", () => {
    expect(isTransientUpdateError(new Error("some novel failure mode"))).toBe(true);
  });

  it("handles non-Error values gracefully (stringified)", () => {
    expect(isTransientUpdateError("404 from server")).toBe(false);
    expect(isTransientUpdateError("network blip")).toBe(true);
  });
});

describe("jitterMs", () => {
  it("returns a value in [0, maxMs)", () => {
    for (let i = 0; i < 100; i++) {
      const v = jitterMs(60_000);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(60_000);
    }
  });

  it("respects a fixed random source (deterministic test)", () => {
    // Math.random stub: always returns 0.5 -> jitter = floor(0.5 * maxMs).
    const stub = () => 0.5;
    expect(jitterMs(60_000, stub)).toBe(30_000);
    expect(jitterMs(100, stub)).toBe(50);
  });

  it("STARTUP_JITTER_MAX_MS is the documented window", () => {
    expect(STARTUP_JITTER_MAX_MS).toBe(60_000);
  });

  it("MAX_UPDATE_RETRIES is bounded so a flapping network can't burn CPU", () => {
    expect(MAX_UPDATE_RETRIES).toBe(3);
  });
});

describe("attachSuspendWakeListeners", () => {
  function makeFakePowerMonitor() {
    // Minimal EventEmitter stand-in; we only use on / removeListener.
    const ee = new EventEmitter();
    return {
      on: (event: string, listener: (...args: unknown[]) => void) =>
        ee.on(event, listener),
      removeListener: (event: string, listener: (...args: unknown[]) => void) =>
        ee.off(event, listener),
      // Test helpers:
      emit: (event: string, ...args: unknown[]) => ee.emit(event, ...args),
    };
  }

  it("wires suspend to onPause and resume to onResume", () => {
    const pm = makeFakePowerMonitor();
    const pauses: number[] = [];
    const resumes: number[] = [];
    const detach = attachSuspendWakeListeners(
      pm,
      () => pauses.push(Date.now()),
      () => resumes.push(Date.now()),
    );

    pm.emit("suspend");
    pm.emit("resume");
    pm.emit("suspend");
    pm.emit("resume");
    detach();
    pm.emit("suspend"); // after detach — must NOT count

    expect(pauses).toHaveLength(2);
    expect(resumes).toHaveLength(2);
  });

  it("detach returns a working unsubscribe function (no leaks)", () => {
    const pm = makeFakePowerMonitor();
    let paused = 0;
    let resumed = 0;
    const detach = attachSuspendWakeListeners(
      pm,
      () => paused++,
      () => resumed++,
    );
    pm.emit("suspend");
    pm.emit("resume");
    detach();
    pm.emit("suspend");
    pm.emit("resume");

    expect(paused).toBe(1);
    expect(resumed).toBe(1);
  });
});

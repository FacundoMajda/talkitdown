// Spawns and manages the `python -m engine` child process, relaying its
// newline-delimited JSON stdio protocol. Translated from the previous
// apps/desktop/electron/src/main/index.js skeleton (plain JS, no bundler) —
// that logic was already working and verified, so it's reused rather than
// reinvented.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { app } from "electron";
import { createLogger } from "../shared/logger";
import { ENGINE_EVENTS } from "../shared/protocol";
import type { EngineCommandMessage, EngineOutboundMessage } from "../shared/protocol";
import { getLlmKeyPlaintext } from "./ipc";

const log = createLogger("engine");

// This file lives at apps/desktop/src/main/engine.ts — repo root is 4 levels up.
// (The prior skeleton lived one level deeper, at .../electron/src/main/, and
// had a real bug here once from miscounting this depth — verified afresh.)
const REPO_ROOT = path.join(__dirname, "..", "..", "..", "..");

function resolvePythonPath(): string {
  const venvPython = path.join(REPO_ROOT, ".venv", "Scripts", "python.exe");
  return existsSync(venvPython) ? venvPython : "python";
}

/** Overrides the spawned command -- only used by tests, so they can drive a
 * small fake stdio script instead of the real Python engine and still
 * exercise the real spawn/parse/buffer/send logic below. */
export interface EngineProcessCommand {
  command: string;
  args: string[];
  cwd: string;
}

/** Dev: the project's own venv + `-m engine`, run from the repo root.
 * Packaged: the PyInstaller-compiled exe (see scripts/package_engine.ps1 +
 * forge.config.ts's extraResource), which forge copies to
 * `resourcesPath/talkitdown-engine/`. Never a hardcoded personal path or a
 * path relative to the current working directory -- both break the moment
 * the app runs on a machine that isn't this one. */
function resolveEngineCommand(): EngineProcessCommand {
  if (app.isPackaged) {
    const exePath = path.join(process.resourcesPath, "talkitdown-engine", "talkitdown-engine.exe");
    return { command: exePath, args: [], cwd: path.dirname(exePath) };
  }
  const rustEngine = path.join(REPO_ROOT, "engine-rs", "target", "release", "tid-engine.exe");
  if (existsSync(rustEngine)) {
    return { command: rustEngine, args: [], cwd: path.dirname(rustEngine) };
  }
  return { command: resolvePythonPath(), args: ["-m", "engine"], cwd: REPO_ROOT };
}

// If the engine dies within this long after starting, count it as a rapid
// crash rather than a stable run that merely ended -- e.g. an audio/model
// native crash right at startup, not "ran fine for an hour then lost power".
const RAPID_CRASH_WINDOW_MS = 5000;
// After this many rapid crashes in a row, stop auto-restarting -- a process
// that dies instantly every time isn't going to be fixed by trying again,
// and looping forever would just spam new child processes.
const MAX_RAPID_CRASHES = 3;
const RESPAWN_DELAY_MS = 1000;

export class EngineProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuffer = "";
  // Set by stop() right before killing -- distinguishes an intentional
  // shutdown from the process dying/crashing on its own, so only the
  // latter surfaces as an Error event to the UI.
  private stopRequested = false;
  private startedAt = 0;
  private rapidCrashCount = 0;
  private respawnTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly onMessage: (message: EngineOutboundMessage) => void,
    private readonly commandOverride?: EngineProcessCommand,
  ) {}

  /** Synthesize an Error event through the same channel the real engine's
   * own Error events use -- ErrorBanner and everything downstream already
   * knows how to render this shape; no new plumbing needed. */
  private emitError(message: string): void {
    this.onMessage({ event: ENGINE_EVENTS.ERROR, data: { message } });
  }

  start(): void {
    if (this.child) return;
    this.stopRequested = false;
    if (this.respawnTimer) {
      clearTimeout(this.respawnTimer);
      this.respawnTimer = null;
    }
    this.startedAt = Date.now();
    // A respawned child starts this.stdoutBuffer fresh -- otherwise an
    // incomplete trailing line left over from the PREVIOUS (crashed)
    // process's stdout would prefix the new process's first chunk and
    // break JSON parsing for however long it took to resync.
    this.stdoutBuffer = "";

    const { command, args, cwd } = this.commandOverride ?? resolveEngineCommand();
    log.info(`spawning engine: ${command} ${args.join(" ")} (cwd=${cwd})`);
    // windowsHide: the engine is a console-subsystem exe (both `python.exe`
    // in dev and the PyInstaller `--console` build in prod, needed so
    // stdout/stderr are real pipes) -- without this Windows can flash a
    // console window even though stdio is fully piped.
    this.child = spawn(command, args, {
      cwd,
      windowsHide: true,
      // Windows picks stdio encoding from the OS ANSI codepage unless told
      // otherwise -- belt-and-suspenders alongside engine/main.py's own
      // sys.stdout/stdin.reconfigure(encoding="utf-8"), in case that ever
      // runs on a Python build old enough to lack reconfigure() (3.6),
      // or a future refactor drops it.
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
        // 0.5.4: BYOK via safeStorage -- pass the plaintext key as an env
        // var so the engine's get_settings() picks it up on first read,
        // before any IPC handshake. The plaintext lives only in this
        // process's env; it is not persisted to settings.json by the
        // engine (set_settings() strips it as defense in depth).
        TALKITDOWN_LLM_API_KEY: getLlmKeyPlaintext() ?? "",
        OPENAI_API_KEY: getLlmKeyPlaintext() ?? "",
      },
    });

    this.child.stdout.on("data", (chunk: Buffer) => {
      this.stdoutBuffer += chunk.toString();
      const lines = this.stdoutBuffer.split("\n");
      this.stdoutBuffer = lines.pop() ?? ""; // keep the last (possibly incomplete) line

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          this.onMessage(JSON.parse(trimmed) as EngineOutboundMessage);
        } catch (err) {
          log.error("failed to parse stdout line", trimmed, err);
        }
      }
    });

    this.child.stderr.on("data", (chunk: Buffer) => {
      log.error("stderr", chunk.toString());
    });

    this.child.on("exit", (code, signal) => {
      log.info(`process exited (code=${code}, signal=${signal})`);
      this.child = null;
      if (this.stopRequested || code === 0) return;

      const aliveMs = Date.now() - this.startedAt;
      this.rapidCrashCount = aliveMs < RAPID_CRASH_WINDOW_MS ? this.rapidCrashCount + 1 : 0;

      if (this.rapidCrashCount >= MAX_RAPID_CRASHES) {
        log.error(`engine crashed ${this.rapidCrashCount} times in a row -- giving up on auto-restart`);
        this.emitError(
          "The transcription engine keeps crashing. Try restarting talkitdown.",
        );
        return;
      }

      log.info(`engine crashed unexpectedly (alive ${aliveMs}ms) -- respawning in ${RESPAWN_DELAY_MS}ms`);
      this.emitError("The transcription engine stopped unexpectedly. Restarting...");
      this.respawnTimer = setTimeout(() => this.start(), RESPAWN_DELAY_MS);
    });

    this.child.on("error", (err) => {
      log.error("failed to start", err);
      // Without this, a spawn() failure (e.g. ENOENT) leaves this.child
      // set to a dead handle forever -- start()'s own `if (this.child)
      // return` guard would then silently no-op every future retry, with
      // no way back short of restarting the whole app.
      this.child = null;
      this.emitError(
        "The transcription engine failed to start. Try reinstalling talkitdown.",
      );
    });
  }

  send(message: EngineCommandMessage): void {
    if (!this.child || !this.child.stdin.writable) {
      log.error("cannot send command, engine process is not running", message);
      return;
    }
    this.child.stdin.write(JSON.stringify(message) + "\n");
  }

  /** 0.5.4: push the latest saved LLM API key into the running engine
   *  after a Settings change. Decrypts via safeStorage, sends a
   *  set_llm_api_key command. No-op if the engine isn't running (next
   *  spawn picks up the env var). */
  pushLlmKey(): void {
    if (!this.child || !this.child.stdin.writable) return;
    const key = getLlmKeyPlaintext() ?? "";
    this.send({
      cmd: "set_llm_api_key",
      args: { key },
      id: crypto.randomUUID(),
    } as unknown as EngineCommandMessage);
  }

  stop(): void {
    this.stopRequested = true;
    if (this.respawnTimer) {
      clearTimeout(this.respawnTimer);
      this.respawnTimer = null;
    }
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
  }
}

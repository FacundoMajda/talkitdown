import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EngineProcess } from "./engine";
import type { EngineOutboundMessage } from "../shared/protocol";

const FIXTURE = path.join(__dirname, "__fixtures__", "fake-engine.mjs");

/** Real spawn/parse/buffer/send integration test -- drives EngineProcess
 * against an actual child process speaking the real stdio protocol, not a
 * mock of EngineProcess itself. This is the flow that matters: Electron main
 * <-> a real process's stdin/stdout, exactly as it runs against the real
 * Python engine, just swapping which executable sits on the other end. */
describe("EngineProcess (real child-process integration)", () => {
  let proc: EngineProcess | null = null;

  afterEach(() => {
    proc?.stop();
    proc = null;
  });

  function waitFor(predicate: (m: EngineOutboundMessage) => boolean, timeoutMs = 5000): Promise<EngineOutboundMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting for message")), timeoutMs);
      proc = new EngineProcess(
        (message) => {
          if (predicate(message)) {
            clearTimeout(timer);
            resolve(message);
          }
        },
        { command: process.execPath, args: [FIXTURE], cwd: __dirname },
      );
      proc.start();
    });
  }

  it("receives a real AudioStarted event after sending start_transcription", async () => {
    const waiting = waitFor((m) => "event" in m && m.event === "AudioStarted");
    // proc is assigned synchronously inside waitFor before this line runs.
    proc!.send({ cmd: "start_transcription", args: {} });

    const message = await waiting;
    expect(message).toEqual({ event: "AudioStarted", data: {} });
  });

  it("correlates a command reply by id through the real process", async () => {
    const waiting = waitFor((m) => "id" in m && m.id === "req-1");
    proc!.send({ cmd: "get_settings", args: {}, id: "req-1" });

    const message = await waiting;
    expect(message).toEqual({ id: "req-1", result: { echoedCmd: "get_settings" } });
  });

  it("receives RecordingStopped after stop_transcription", async () => {
    const waiting = waitFor((m) => "event" in m && m.event === "RecordingStopped");
    proc!.send({ cmd: "stop_transcription", args: {} });

    const message = await waiting;
    expect(message).toEqual({ event: "RecordingStopped", data: {} });
  });

  it("surfaces an Error event when the engine binary can't be spawned at all", async () => {
    const message = await new Promise<EngineOutboundMessage>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out")), 5000);
      proc = new EngineProcess(
        (m) => {
          if ("event" in m && m.event === "Error") {
            clearTimeout(timer);
            resolve(m);
          }
        },
        { command: "C:/definitely/not/a/real/path/talkitdown-engine.exe", args: [], cwd: __dirname },
      );
      proc.start();
    });

    expect(message).toMatchObject({
      event: "Error",
      data: { message: expect.stringContaining("failed to start") },
    });
  });

  it("surfaces an Error event when the engine exits on its own with a non-zero code", async () => {
    const message = await new Promise<EngineOutboundMessage>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out")), 5000);
      proc = new EngineProcess(
        (m) => {
          if ("event" in m && m.event === "Error") {
            clearTimeout(timer);
            resolve(m);
          }
        },
        { command: process.execPath, args: ["-e", "process.exit(1)"], cwd: __dirname },
      );
      proc.start();
    });

    expect(message).toMatchObject({
      event: "Error",
      data: { message: expect.stringContaining("stopped unexpectedly") },
    });
  });

  it("auto-respawns after a crash, then gives up after 3 rapid crashes in a row", async () => {
    const messages: string[] = [];
    const gaveUp = new Promise<void>((resolve) => {
      proc = new EngineProcess(
        (m) => {
          if ("event" in m && m.event === "Error") {
            const message = (m.data as { message: string }).message;
            messages.push(message);
            if (message.includes("keeps crashing")) resolve();
          }
        },
        { command: process.execPath, args: ["-e", "process.exit(1)"], cwd: __dirname },
      );
      proc.start();
    });

    await gaveUp;

    // 2 "stopped unexpectedly, restarting" errors (crashes 1 and 2 both
    // retry) plus the final "keeps crashing, giving up" one on crash 3 --
    // that 3rd crash hits MAX_RAPID_CRASHES and isn't retried at all.
    expect(messages).toHaveLength(3);
    expect(messages[0]).toContain("stopped unexpectedly");
    expect(messages[2]).toContain("keeps crashing");
  }, 10_000);

  it("does NOT surface an Error event when stop() causes the exit", async () => {
    let sawError = false;
    proc = new EngineProcess(
      (m) => {
        if ("event" in m && m.event === "Error") sawError = true;
      },
      { command: process.execPath, args: [FIXTURE], cwd: __dirname },
    );
    proc.start();
    await new Promise((r) => setTimeout(r, 200)); // let it actually spawn before stopping
    proc.stop();
    await new Promise((r) => setTimeout(r, 500)); // let the exit event fire
    expect(sawError).toBe(false);
  });
});

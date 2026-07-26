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
});

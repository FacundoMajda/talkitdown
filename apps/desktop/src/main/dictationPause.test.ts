import { describe, expect, it, vi } from "vitest";
import { createDictationPauseController } from "./dictationPause";
import type { EngineProcess } from "./engine";

function fakeEngine() {
  return { send: vi.fn() } as unknown as EngineProcess & { send: ReturnType<typeof vi.fn> };
}

describe("createDictationPauseController", () => {
  it("does nothing on pause() when no Dictate session is active", () => {
    const engine = fakeEngine();
    const controller = createDictationPauseController(engine);

    controller.pause();

    expect(engine.send).not.toHaveBeenCalled();
  });

  it("stops the active Dictate session on pause() and resumes it on resume()", () => {
    const engine = fakeEngine();
    const controller = createDictationPauseController(engine);

    controller.onCommand({ cmd: "start_dictation", args: { mic_device: 3 } });
    controller.onEngineMessage({ event: "AudioStarted", data: { session_id: "dictate_123" } });

    controller.pause();
    expect(engine.send).toHaveBeenCalledWith({ cmd: "stop_dictation" });

    controller.resume();
    expect(engine.send).toHaveBeenCalledWith({
      cmd: "start_dictation",
      args: { resume_session_id: "dictate_123", mic_device: 3 },
    });
  });

  it("ignores Transcribe sessions -- pause() is a no-op while only Transcribe is recording", () => {
    const engine = fakeEngine();
    const controller = createDictationPauseController(engine);

    controller.onEngineMessage({ event: "AudioStarted", data: { session_id: "transcribe_456" } });
    controller.pause();

    expect(engine.send).not.toHaveBeenCalled();
  });

  it("resume() is a no-op if nothing was paused", () => {
    const engine = fakeEngine();
    const controller = createDictationPauseController(engine);

    controller.resume();

    expect(engine.send).not.toHaveBeenCalled();
  });

  it("clears the active session when RecordingStopped arrives on its own (e.g. explicit stop)", () => {
    const engine = fakeEngine();
    const controller = createDictationPauseController(engine);

    controller.onEngineMessage({ event: "AudioStarted", data: { session_id: "dictate_789" } });
    controller.onEngineMessage({ event: "RecordingStopped", data: { session_id: "dictate_789" } });

    controller.pause();

    expect(engine.send).not.toHaveBeenCalled();
  });
});

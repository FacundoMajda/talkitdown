import { describe, expect, it } from "vitest";
import { buildStartArgs } from "./RecordingButton";

describe("buildStartArgs -- what a Start click actually sends to the engine", () => {
  it("Dictate is always mic-only, ignoring transcribeIncludeMic", () => {
    const args = buildStartArgs({
      mode: "dictate",
      transcribeIncludeMic: false,
      selectedDeviceIndex: null,
      selectedMicDeviceIndex: null,
    });

    expect(args).toEqual({ mic: true });
  });

  it("Transcribe with the mic toggle off never sets mic", () => {
    const args = buildStartArgs({
      mode: "transcribe",
      transcribeIncludeMic: false,
      selectedDeviceIndex: null,
      selectedMicDeviceIndex: null,
    });

    expect(args).toEqual({ mic: false });
  });

  it("Transcribe with the mic toggle on sets mic -- the actual opt-in path", () => {
    const args = buildStartArgs({
      mode: "transcribe",
      transcribeIncludeMic: true,
      selectedDeviceIndex: null,
      selectedMicDeviceIndex: null,
    });

    expect(args).toEqual({ mic: true });
  });

  it("passes the loopback device only for Transcribe, never for Dictate", () => {
    const transcribeArgs = buildStartArgs({
      mode: "transcribe",
      transcribeIncludeMic: false,
      selectedDeviceIndex: 4,
      selectedMicDeviceIndex: null,
    });
    expect(transcribeArgs).toEqual({ mic: false, device: 4 });

    const dictateArgs = buildStartArgs({
      mode: "dictate",
      transcribeIncludeMic: false,
      selectedDeviceIndex: 4,
      selectedMicDeviceIndex: null,
    });
    expect(dictateArgs).toEqual({ mic: true }); // device 4 (loopback) never leaks into a mic-only session
  });

  it("passes the mic device whenever mic ends up enabled, Dictate or Transcribe+Mic alike", () => {
    const dictateArgs = buildStartArgs({
      mode: "dictate",
      transcribeIncludeMic: false,
      selectedDeviceIndex: null,
      selectedMicDeviceIndex: 2,
    });
    expect(dictateArgs).toEqual({ mic: true, mic_device: 2 });

    const transcribeWithMicArgs = buildStartArgs({
      mode: "transcribe",
      transcribeIncludeMic: true,
      selectedDeviceIndex: null,
      selectedMicDeviceIndex: 2,
    });
    expect(transcribeWithMicArgs).toEqual({ mic: true, mic_device: 2 });
  });

  it("omits mic_device when Transcribe's mic toggle is off, even if a mic device is selected", () => {
    const args = buildStartArgs({
      mode: "transcribe",
      transcribeIncludeMic: false,
      selectedDeviceIndex: null,
      selectedMicDeviceIndex: 2,
    });

    expect(args).toEqual({ mic: false });
  });
});

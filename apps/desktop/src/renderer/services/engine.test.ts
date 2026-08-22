import { beforeEach, describe, expect, it } from "vitest";
import type { TalkitdownBridge } from "../../preload/preload";
import type { EngineCommandMessage, EngineOutboundMessage } from "../../shared/protocol";

/** A fake window.talkitdown -- no Electron/DOM needed to test call()'s
 * id-correlation logic, which is pure message-passing over this interface. */
class FakeBridge implements TalkitdownBridge {
  sent: EngineCommandMessage[] = [];
  private listeners: Array<(message: EngineOutboundMessage) => void> = [];

  send = (message: EngineCommandMessage): void => {
    this.sent.push(message);
  };

  onMessage = (callback: (message: EngineOutboundMessage) => void): (() => void) => {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter((cb) => cb !== callback);
    };
  };

  /** Simulate the engine replying on stdout. */
  reply(message: EngineOutboundMessage): void {
    for (const listener of this.listeners) listener(message);
  }

  getLaunchAtLogin = (): Promise<boolean> => Promise.resolve(false);
  setLaunchAtLogin = (): Promise<void> => Promise.resolve();
  pickFolder = (): Promise<string | null> => Promise.resolve(null);
  openFolder = (): Promise<string> => Promise.resolve("");
  revealInFolder = (): Promise<string> => Promise.resolve("");
  getPaths = (): Promise<never> => Promise.resolve({} as never);
  llmEncryptionAvailable = (): Promise<boolean> => Promise.resolve(false);
  llmHasKey = (): Promise<boolean> => Promise.resolve(false);
  llmSetKey = (): Promise<void> => Promise.resolve();
  llmClearKey = (): Promise<void> => Promise.resolve();
  // The five updater methods aren't exercised by the engine-service tests,
  // but the interface forces them to exist; a no-op stub keeps the test
  // honest without coupling it to updater behaviour.
  listBackups = (): Promise<never[]> => Promise.resolve([]);
  showMainWindow = (): Promise<void> => Promise.resolve();
  getUpdaterPin = (): Promise<null> => Promise.resolve(null);
  setUpdaterPin = (): Promise<never> => Promise.resolve({} as never);
  clearUpdaterPin = (): Promise<never> => Promise.resolve({} as never);
  onUpdaterEvent = (): (() => void) => () => {};
  // Vercel AI SDK — no-op stubs for tests
  aiCheckHealth = (): Promise<{ available: boolean; status_code: number | null; hint: string }> =>
    Promise.resolve({ available: false, status_code: null, hint: "stub" });
  aiListModels = (): Promise<Array<{ id: string; name: string }>> => Promise.resolve([]);
  aiChat = (): Promise<{ ok?: boolean; error?: string }> => Promise.resolve({ ok: true });
  aiSummarize = (): Promise<{ ok?: boolean; error?: string }> => Promise.resolve({ ok: true });
  aiCancel = (): Promise<{ cancelled: boolean }> => Promise.resolve({ cancelled: false });
  aiListTemplates = (): Promise<unknown[]> => Promise.resolve([]);
  onAiStream = (): (() => void) => () => {};
}

let bridge: FakeBridge;

beforeEach(() => {
  bridge = new FakeBridge();
  (globalThis as unknown as { window: { talkitdown: TalkitdownBridge } }).window = {
    talkitdown: bridge,
  };
});

describe("services/engine.ts call() id correlation", () => {
  it("sends the command with an id and resolves when the matching reply arrives", async () => {
    const { startTranscription } = await import("./engine");

    const promise = startTranscription({ device: 3 });
    expect(bridge.sent).toHaveLength(1);
    expect(bridge.sent[0]?.cmd).toBe("start_transcription");
    expect(bridge.sent[0]?.args).toEqual({ device: 3 });
    const sentId = bridge.sent[0]?.id;
    expect(sentId).toBeDefined();

    bridge.reply({ id: sentId!, result: true });

    await expect(promise).resolves.toBe(true);
  });

  it("rejects when the reply carries an error", async () => {
    const { stopTranscription } = await import("./engine");

    const promise = stopTranscription();
    const sentId = bridge.sent[0]?.id;

    bridge.reply({ id: sentId!, error: "engine not running" });

    await expect(promise).rejects.toThrow("engine not running");
  });

  it("ignores replies for a different id, resolving only the matching call", async () => {
    const { search } = await import("./engine");

    const first = search("foo");
    const second = search("bar");
    const firstId = bridge.sent[0]?.id;
    const secondId = bridge.sent[1]?.id;
    expect(firstId).not.toBe(secondId);

    // Reply to the second call first -- the first promise must stay pending.
    bridge.reply({ id: secondId!, result: [{ session_id: "s2" }] });
    bridge.reply({ id: firstId!, result: [{ session_id: "s1" }] });

    await expect(first).resolves.toEqual([{ session_id: "s1" }]);
    await expect(second).resolves.toEqual([{ session_id: "s2" }]);
  });

  it("maps exportSessionSrt to the export_session_srt command with the session id", async () => {
    const { exportSessionSrt } = await import("./engine");

    const promise = exportSessionSrt("transcribe_123");
    const sent = bridge.sent[0]!;
    expect(sent.cmd).toBe("export_session_srt");
    expect(sent.args).toEqual({ session_id: "transcribe_123" });

    bridge.reply({ id: sent.id!, result: "/fake/sessions/out.srt" });

    await expect(promise).resolves.toBe("/fake/sessions/out.srt");
  });

  it("listLlmModels sends list_llm_models command and resolves with model list", async () => {
    const { listLlmModels } = await import("./engine");

    const promise = listLlmModels();
    expect(bridge.sent[0]?.cmd).toBe("list_llm_models");

    const models = [{ id: "gpt-4o", name: "GPT-4o" }];
    bridge.reply({ id: bridge.sent[0]!.id!, result: models });

    await expect(promise).resolves.toEqual(models);
  });

  it("cancelSummarize sends cancel_summarize with stream_id", async () => {
    const { cancelSummarize } = await import("./engine");

    const promise = cancelSummarize("stream-abc");
    expect(bridge.sent[0]?.cmd).toBe("cancel_summarize");
    expect(bridge.sent[0]?.args).toEqual({ stream_id: "stream-abc" });

    bridge.reply({ id: bridge.sent[0]!.id!, result: { cancelled: true, stream_id: "stream-abc" } });

    await expect(promise).resolves.toEqual({ cancelled: true, stream_id: "stream-abc" });
  });

  it("chatStream sends chat_stream command with transcript and question", async () => {
    const { chatStream } = await import("./engine");

    const promise = chatStream("stream-xyz", "transcript text", "what was decided?", []);
    expect(bridge.sent[0]?.cmd).toBe("chat_stream");
    expect(bridge.sent[0]?.args).toEqual({
      stream_id: "stream-xyz",
      transcript: "transcript text",
      question: "what was decided?",
      history: [],
    });

    bridge.reply({ id: bridge.sent[0]!.id!, result: { stream_id: "stream-xyz", started: true } });

    await expect(promise).resolves.toEqual({ stream_id: "stream-xyz", started: true });
  });
});

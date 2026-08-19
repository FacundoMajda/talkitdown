// Pauses Dictate's mic capture while the main window is hidden/minimized to
// the tray -- beta feedback: clicking X hides the window, but the mic kept
// listening in the background with no visible "recording" indicator once
// the window was out of view. Resumes the same session (via
// resume_session_id) when the window comes back, so the transcript just has
// a gap for however long it was hidden, rather than becoming two sessions.
//
// Deliberately scoped to Dictate only -- Transcribe (system audio, with or
// without the "also capture my microphone" opt-in) is meant to keep running
// while minimized; that's the actual point of it being a tray-resident app
// (e.g. transcribing a meeting while you work in another window). Pausing
// that too would be a regression, not a fix.
import { ENGINE_COMMANDS, ENGINE_EVENTS, isEngineEventMessage } from "../shared/protocol";
import type { EngineCommandMessage, EngineOutboundMessage } from "../shared/protocol";
import type { EngineProcess } from "./engine";

const DICTATE_SESSION_PREFIX = "dictate_";

export interface DictationPauseController {
  /** Call for every command the renderer sends the engine, before/after
   * relaying it -- this is how we learn which mic_device the current
   * Dictate session actually started with, without duplicating state the
   * renderer already owns. */
  onCommand(message: EngineCommandMessage): void;
  /** Call for every message the engine emits (the same feed already
   * forwarded to every window) -- tracks whether a Dictate session is
   * currently the one actively recording. */
  onEngineMessage(message: EngineOutboundMessage): void;
  /** Window hid or minimized: stop the active Dictate session, if any. */
  pause(): void;
  /** Window shown or restored: resume whatever Dictate session pause()
   * stopped, if any. */
  resume(): void;
}

export function createDictationPauseController(engine: EngineProcess): DictationPauseController {
  let activeDictateSessionId: string | null = null;
  let pausedSessionId: string | null = null;
  let lastMicDevice: number | undefined;

  return {
    onCommand(message) {
      if (message.cmd === ENGINE_COMMANDS.START_DICTATION) {
        const args = (message.args ?? {}) as { mic_device?: number };
        lastMicDevice = args.mic_device;
      }
    },

    onEngineMessage(message) {
      if (!isEngineEventMessage(message)) return;
      const sessionId = message.data?.session_id;
      if (typeof sessionId !== "string") return;

      if (message.event === ENGINE_EVENTS.AUDIO_STARTED && sessionId.startsWith(DICTATE_SESSION_PREFIX)) {
        activeDictateSessionId = sessionId;
      } else if (message.event === ENGINE_EVENTS.RECORDING_STOPPED && sessionId === activeDictateSessionId) {
        activeDictateSessionId = null;
      }
    },

    pause() {
      if (!activeDictateSessionId) return;
      pausedSessionId = activeDictateSessionId;
      activeDictateSessionId = null;
      engine.send({ cmd: ENGINE_COMMANDS.STOP_DICTATION });
    },

    resume() {
      if (!pausedSessionId) return;
      const resumeSessionId = pausedSessionId;
      pausedSessionId = null;
      engine.send({
        cmd: ENGINE_COMMANDS.START_DICTATION,
        args: { resume_session_id: resumeSessionId, mic_device: lastMicDevice },
      });
    },
  };
}

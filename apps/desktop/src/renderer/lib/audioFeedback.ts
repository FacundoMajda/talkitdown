// Short start/stop recording cues via the Web Audio API -- no audio asset
// file, no new dependency, matches Handy's own default (audio feedback on)
// since the compact recording pill has no persistent visible "recording"
// chrome once the surface shrinks. A single shared AudioContext is created
// lazily on first use (browsers refuse to start one before a user gesture
// has occurred, which the record button's own click already satisfies).
let ctx: AudioContext | null = null;

function getContext(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

function playTone(frequency: number, durationSec: number): void {
  const audioCtx = getContext();
  const oscillator = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  oscillator.frequency.value = frequency;
  oscillator.type = "sine";
  // Fade out rather than a hard stop -- avoids an audible click at the end.
  gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durationSec);
  oscillator.connect(gain);
  gain.connect(audioCtx.destination);
  oscillator.start();
  oscillator.stop(audioCtx.currentTime + durationSec);
}

/** Higher-pitched, short -- recording began. */
export function playRecordingStartedCue(): void {
  playTone(880, 0.12);
}

/** Lower-pitched, short -- recording ended. */
export function playRecordingStoppedCue(): void {
  playTone(440, 0.12);
}

import type { CSSProperties, MouseEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useEngineEvents } from "@/hooks/useEngineEvents";
import { cn } from "@/lib/utils";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("OverlayApp");

// Liquid-capsule overlay: the shape and motion ARE the state, no icons/labels
// beyond what's shown inside the capsule itself (see
// docs/v0.5.0-overlay-liquid-capsule-spec.md). Same store/hook as the main
// window, but this file is bundled into a separate renderer process (its own
// BrowserWindow), so it gets its own store instance -- fed by the same engine
// event stream, which main.ts broadcasts to every window.
//
// Three stacked layers, deliberately separated:
//  - outer: just size (via `layout`, FLIP-based -- compositor transform, no
//    per-frame reflow) and stacking context.
//  - material: the glass surface -- squash/stretch, idle breathing, and the
//    brief organic border-radius wobble on a phase change. Purely decorative,
//    so it's the one layer allowed to visually distort.
//  - content: text/dot/spinner, never scaled, so typography stays crisp.
// No SVG filters (feDisplacementMap/goo) -- those are a known jank risk in
// Chromium/Electron on a transparent always-on-top window that must stay
// glanceable in <200ms. Everything here is transform/opacity/border-radius,
// which browsers composite on the GPU without a repaint of the tree.
type Phase = "idle" | "preparing" | "listening" | "error";

const WIDTH: Record<Exclude<Phase, "error">, number> = { idle: 20, preparing: 130, listening: 320 };
const HEIGHT: Record<Exclude<Phase, "error">, number> = { idle: 20, preparing: 56, listening: 56 };
const OPENNESS: Record<Phase, number> = { idle: 0, preparing: 0.4, listening: 1, error: 0.55 };
const ORGANIC_RADIUS = "46% 54% 58% 42% / 52% 44% 56% 48%";
const PILL_RADIUS = "9999px";

const ERROR_BASE_HEIGHT = 56; // one line -- same footprint as `listening`/`preparing`.
const ERROR_LINE_HEIGHT = 20;
const ERROR_CHARS_PER_PX = 7; // matches errorWidth's own per-char estimate below.

// ponytail: character-count heuristic, not a real text measurement -- good
// enough for a single-line status message. Upgrade to measuring a hidden
// span's getBoundingClientRect() if this ever visibly mis-sizes.
function errorWidth(text: string): number {
  return Math.min(360, Math.max(160, text.length * ERROR_CHARS_PER_PX + 56));
}

// Once errorWidth above hits its 360px cap, a longer message no longer has
// room to grow sideways -- it needs to wrap onto more lines instead, and the
// capsule needs to grow taller to fit them (see the `break-words
// wrap-anywhere` text below, which replaces the old single-line `truncate`).
// Same heuristic spirit as errorWidth: estimate how many lines the capped
// width leaves room for, not a real measurement.
function errorHeight(text: string): number {
  const width = errorWidth(text);
  if (width < 360) return ERROR_BASE_HEIGHT; // still fits on one line
  const charsPerLine = Math.floor((360 - 56) / ERROR_CHARS_PER_PX);
  const lines = Math.ceil(text.length / charsPerLine);
  return ERROR_BASE_HEIGHT + (lines - 1) * ERROR_LINE_HEIGHT;
}

// Springs, never linear easing -- the brief compares this directly to the
// macOS Dock bounce. Grow and shrink get *different* springs: growing is
// explosive (low damping, real overshoot -- the "stretch" beat), shrinking is
// contained (higher damping -- an exhale settling, not a rebound).
const GROW_SPRING = { type: "spring" as const, stiffness: 380, damping: 16, mass: 0.8 };
const SHRINK_SPRING = { type: "spring" as const, stiffness: 260, damping: 26, mass: 1 };
// Snappier and more clipped -- a "breath", not a bounce.
const BREATH_SPRING = { type: "spring" as const, stiffness: 260, damping: 14, mass: 0.5 };
const IDLE_BREATH = { duration: 5, repeat: Infinity, repeatType: "mirror" as const, ease: "easeInOut" as const };
const MORPH_RADIUS_TRANSITION = { duration: 0.28, ease: "easeOut" as const };
const CONTENT_FADE = { duration: 0.2, delay: 0.08 };

// Fades the far edge of truncated text instead of cutting it -- a hard
// truncate reads cheap on translucent glass.
const FADE_MASK: CSSProperties = {
  WebkitMaskImage: "linear-gradient(to right, black 85%, transparent 100%)",
  maskImage: "linear-gradient(to right, black 85%, transparent 100%)",
};

export function OverlayApp() {
  useEngineEvents();
  const status = useEngineStore((s) => s.status);
  const errorMessage = useEngineStore((s) => s.errorMessage);
  const modelDownloading = useEngineStore((s) => s.modelDownloading);
  const partialTranscript = useEngineStore((s) => s.partialTranscript);
  const mode = useEngineStore((s) => s.mode);
  const setMode = useEngineStore((s) => s.setMode);

  // One-time load: the overlay is its own renderer/store instance (see
  // header comment) and, unlike the main window, is never told about
  // settings changes made elsewhere while it's hidden -- it only ever
  // learns active_mode fresh on launch, or from its own click below. A
  // real cross-window live-sync would need the engine to broadcast a
  // settings-changed event; not worth it for how rarely mode is switched
  // from two windows in the same session.
  useEffect(() => {
    engineService
      .getSettings()
      .then((settings) => setMode(settings.active_mode))
      .catch((err) => log.error("failed to load active_mode", err));
  }, []);

  const phase: Phase = modelDownloading
    ? "preparing"
    : status === "Error"
      ? "error"
      : status === "Recording"
        ? "listening"
        : "idle";

  // The capsule doubles as the overlay's only command surface: idle click
  // switches mode (nothing is running yet, so there's nothing to disturb),
  // any other active phase's click stops whatever that mode started.
  // `busy` exists only to stop a rapid double-click from firing the stop
  // command twice -- RecordingButton.tsx hit exactly this with stray clicks
  // fragmenting one recording into several sessions.
  const [busy, setBusy] = useState(false);

  // Right-click always brings the main window back -- the overlay is the
  // only thing visible once it's hidden, so this needs its own way back
  // rather than only the tray icon's "Show".
  function handleCapsuleContextMenu(e: MouseEvent) {
    e.preventDefault();
    window.talkitdown.showMainWindow().catch((err) => log.error("failed to show main window", err));
  }

  async function handleCapsuleClick() {
    if (busy) return;
    if (phase === "idle") {
      const next = mode === "dictate" ? "transcribe" : "dictate";
      setMode(next);
      try {
        await engineService.setSettings({ active_mode: next });
      } catch (err) {
        log.error("failed to persist active_mode", err);
      }
      return;
    }
    if (phase === "listening" || phase === "preparing") {
      setBusy(true);
      try {
        await (mode === "dictate" ? engineService.stopDictation() : engineService.stopTranscription());
      } catch (err) {
        log.error("failed to stop from overlay", err);
      } finally {
        setBusy(false);
      }
    }
  }

  // "Breathing" while listening is tied to transcript cadence, not raw audio
  // amplitude -- explicitly not an audio waveform visualizer. Every new
  // partial event nudges the shape, the breath spring pulls it back. No text
  // equality check: a streaming model re-emitting the same refined text is
  // still a real cadence tick and should still breathe.
  const [breathing, setBreathing] = useState(false);
  useEffect(() => {
    if (phase !== "listening" || partialTranscript === null) return;
    setBreathing(true);
    const t = setTimeout(() => setBreathing(false), 160);
    return () => clearTimeout(t);
  }, [partialTranscript, phase]);

  const displayedErrorMessage = errorMessage ?? "Something went wrong";
  const targetWidth = phase === "error" ? errorWidth(displayedErrorMessage) : WIDTH[phase];
  const targetHeight = phase === "error" ? errorHeight(displayedErrorMessage) : HEIGHT[phase];
  const prevWidthRef = useRef(targetWidth);
  const growing = targetWidth > prevWidthRef.current;

  // Brief organic wobble right at a phase boundary -- the "melt", not a
  // constant effect. Reset on a timer rather than an animation callback,
  // since it just needs to span the layout transition's settle time.
  const [isMorphing, setIsMorphing] = useState(false);
  const prevPhaseRef = useRef(phase);
  useEffect(() => {
    if (prevPhaseRef.current === phase) return;
    prevPhaseRef.current = phase;
    prevWidthRef.current = targetWidth;
    setIsMorphing(true);
    const t = setTimeout(() => setIsMorphing(false), 300);
    return () => clearTimeout(t);
  }, [phase]);

  // Specular highlight: a gradient, not a filter -- its angle/strength track
  // how "open" the capsule is, so the glass reads as one continuous surface
  // instead of a flat blurred rectangle.
  const openness = useMotionValue(OPENNESS[phase]);
  useEffect(() => {
    const controls = animate(openness, OPENNESS[phase], SHRINK_SPRING);
    return () => controls.stop();
  }, [phase, openness]);
  const highlightBackground = useTransform([openness], ([o = 0]: number[]) => {
    const angle = 95 + o * 20;
    const alpha = 0.06 + o * 0.1;
    return `linear-gradient(${angle}deg, rgba(255,255,255,${alpha}), transparent 45%)`;
  });

  return (
    <div
      className="flex h-screen w-screen items-center justify-center"
      style={{ WebkitAppRegion: "drag" } as CSSProperties}
    >
      <motion.div
        layout
        initial={false}
        transition={{ layout: growing ? GROW_SPRING : SHRINK_SPRING }}
        style={{ width: targetWidth, height: targetHeight }}
        className={cn("no-drag relative", phase !== "error" && "cursor-pointer")}
        onClick={phase === "error" ? undefined : () => void handleCapsuleClick()}
        onContextMenu={handleCapsuleContextMenu}
        title={
          phase === "idle"
            ? `${mode === "dictate" ? "Dictate" : "Transcribe"} mode — click to switch, right-click to open talkitdown`
            : phase === "listening" || phase === "preparing"
              ? "Click to stop, right-click to open talkitdown"
              : "Right-click to open talkitdown"
        }
      >
        <motion.div
          className={cn(
            "absolute inset-0 overflow-hidden",
            phase === "idle"
              ? mode === "dictate"
                ? "bg-red-500/20"
                : "bg-cyan-500/20"
              : "bg-background/70 shadow-[0_8px_32px_rgba(0,0,0,0.28)] ring-1 ring-white/10 backdrop-blur-2xl",
          )}
          animate={{
            borderRadius: isMorphing ? ORGANIC_RADIUS : PILL_RADIUS,
            scale: phase === "idle" ? [1, 1.03, 1] : 1,
            scaleX: phase === "listening" ? (breathing ? 1.015 : 1) : 1,
            scaleY: isMorphing ? 0.93 : phase === "listening" ? (breathing ? 0.95 : 0.97) : 1,
          }}
          transition={{
            borderRadius: MORPH_RADIUS_TRANSITION,
            scale: phase === "idle" ? IDLE_BREATH : BREATH_SPRING,
            scaleX: BREATH_SPRING,
            scaleY: BREATH_SPRING,
            default: BREATH_SPRING,
          }}
        />
        <motion.div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ background: highlightBackground, borderRadius: PILL_RADIUS }}
        />
        <div className="relative flex h-full w-full items-center justify-center">
          {phase === "preparing" && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={CONTENT_FADE}
              className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-foreground/30 border-t-foreground/70"
            />
          )}
          {phase === "listening" && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={CONTENT_FADE}
              className="flex w-full min-w-0 items-center gap-2.5 px-5"
            >
              <motion.span
                animate={{ opacity: breathing ? 1 : 0.7 }}
                transition={BREATH_SPRING}
                className="h-2 w-2 shrink-0 rounded-full bg-orange-500"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground/90" style={FADE_MASK}>
                {partialTranscript?.text}
                <motion.span
                  animate={{ opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
                  className="ml-0.5 inline-block h-4 w-px translate-y-0.5 bg-foreground/60"
                />
              </span>
            </motion.div>
          )}
          {phase === "error" && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={CONTENT_FADE}
              className="w-full break-words wrap-anywhere px-5 py-2 text-center text-sm text-amber-200/90"
            >
              {displayedErrorMessage}
            </motion.div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";

const REVEAL_MS = 800;
const TICK_MS = 15;
const MIN_CHARS_PER_TICK = 2;
const INITIAL_CHARS = 5;

export function useTypewriter(text: string, enabled: boolean): string {
  const [revealedCount, setRevealedCount] = useState(0);
  const startTimeRef = useRef<number | null>(null);
  const lengthRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setRevealedCount(text.length);
      startTimeRef.current = null;
      lengthRef.current = text.length;
      return;
    }
    if (text.length < lengthRef.current) {
      startTimeRef.current = null;
      setRevealedCount(0);
    }
    if (startTimeRef.current === null) {
      startTimeRef.current = Date.now();
      setRevealedCount(Math.min(INITIAL_CHARS, text.length));
    }
    lengthRef.current = text.length;
    const total = text.length;
    const ticks = REVEAL_MS / TICK_MS;
    const perTick = Math.max(MIN_CHARS_PER_TICK, Math.ceil(total / ticks));
    const timer = setInterval(() => {
      setRevealedCount((current) => {
        if (current >= total) {
          clearInterval(timer);
          return total;
        }
        return Math.min(total, current + perTick);
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [text, enabled]);

  return enabled ? text.slice(0, revealedCount) : text;
}

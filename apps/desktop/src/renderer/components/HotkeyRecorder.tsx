import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { buildHotkeyCombo, formatHotkeyCombo } from "@/lib/hotkey";

interface HotkeyRecorderProps {
  value: string;
  onChange: (combo: string) => void;
}

/** Click to record: the next real key combo (at least one modifier + a
 * supported key) replaces the current value. Escape cancels. Standard
 * pattern for this kind of control (VS Code, Discord, Slack all do the
 * same thing) -- a bare modifier press or an unsupported key just keeps
 * waiting rather than exiting, so there's no need to get every keystroke
 * "right" on the first try. */
export function HotkeyRecorder({ value, onChange }: HotkeyRecorderProps) {
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;

    function handleKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecording(false);
        return;
      }
      const combo = buildHotkeyCombo(e);
      if (combo) {
        onChange(combo);
        setRecording(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recording, onChange]);

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="min-w-32 font-mono text-xs"
      onClick={() => setRecording(true)}
    >
      {recording ? "Press keys…" : formatHotkeyCombo(value)}
    </Button>
  );
}

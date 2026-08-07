// Pure logic for HotkeyRecorder (see settings-dialog.tsx) -- kept separate
// from the DOM/React plumbing so the actual capture rules are testable
// without a real keydown event. Mirrors engine/dictation/shortcuts.py's
// parse_hotkey() vocabulary; keep the two in sync by hand if either changes.
const NAMED_KEYS: Record<string, string> = {
  " ": "space",
  "Spacebar": "space",
  "Tab": "tab",
  "Enter": "enter",
  "Backspace": "backspace",
  "Delete": "delete",
  "Insert": "insert",
  "Home": "home",
  "End": "end",
  "PageUp": "pageup",
  "PageDown": "pagedown",
  "ArrowUp": "up",
  "ArrowDown": "down",
  "ArrowLeft": "left",
  "ArrowRight": "right",
};

const MODIFIER_KEYS = new Set(["Control", "Alt", "Shift", "Meta", "ContextMenu", "AltGraph"]);

/** Pure: a raw KeyboardEvent.key -> our canonical key name, or null for a
 * bare modifier press (nothing to record yet -- wait for a real key) or
 * anything outside the supported vocabulary. */
export function normalizeKey(key: string): string | null {
  if (MODIFIER_KEYS.has(key)) return null;
  if (key in NAMED_KEYS) return NAMED_KEYS[key] ?? null;
  if (/^F([1-9]|1[0-2])$/.test(key)) return key.toLowerCase();
  if (/^[a-zA-Z0-9]$/.test(key)) return key.toLowerCase();
  return null;
}

export interface HotkeyEventLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** Pure: build the "mod+mod+...+key" combo a keydown represents, or null
 * if it's not a recordable hotkey yet -- no modifier held (a bare letter
 * would then fire on every ordinary keypress of that key system-wide), or
 * the key itself isn't one we recognize. */
export function buildHotkeyCombo(e: HotkeyEventLike): string | null {
  const keyName = normalizeKey(e.key);
  if (keyName === null) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("ctrl");
  if (e.altKey) mods.push("alt");
  if (e.shiftKey) mods.push("shift");
  if (e.metaKey) mods.push("win");
  if (mods.length === 0) return null;
  return [...mods, keyName].join("+");
}

/** "ctrl+shift+space" -> "Ctrl+Shift+Space", for display only. */
export function formatHotkeyCombo(combo: string): string {
  return combo
    .split("+")
    .map((part) => (part === "win" ? "Win" : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("+");
}

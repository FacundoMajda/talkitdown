import { describe, expect, it } from "vitest";
import { buildHotkeyCombo, formatHotkeyCombo, normalizeKey } from "./hotkey";

describe("normalizeKey", () => {
  it("lowercases a plain letter", () => {
    expect(normalizeKey("D")).toBe("d");
  });

  it("lowercases a digit", () => {
    expect(normalizeKey("5")).toBe("5");
  });

  it("maps space to the canonical name", () => {
    expect(normalizeKey(" ")).toBe("space");
  });

  it("maps named keys", () => {
    expect(normalizeKey("ArrowUp")).toBe("up");
    expect(normalizeKey("Enter")).toBe("enter");
    expect(normalizeKey("Escape")).toBeNull();
  });

  it("maps function keys F1-F12", () => {
    expect(normalizeKey("F9")).toBe("f9");
  });

  it("returns null for a bare modifier press", () => {
    expect(normalizeKey("Control")).toBeNull();
    expect(normalizeKey("Shift")).toBeNull();
    expect(normalizeKey("Meta")).toBeNull();
  });

  it("returns null for an unsupported key", () => {
    expect(normalizeKey("F13")).toBeNull();
    expect(normalizeKey("Dead")).toBeNull();
  });
});

describe("buildHotkeyCombo", () => {
  it("builds a combo from modifiers + key", () => {
    expect(buildHotkeyCombo({ key: " ", ctrlKey: true, altKey: false, shiftKey: true, metaKey: false })).toBe(
      "ctrl+shift+space",
    );
  });

  it("supports the Windows key as a modifier", () => {
    expect(buildHotkeyCombo({ key: "F9", ctrlKey: false, altKey: false, shiftKey: false, metaKey: true })).toBe(
      "win+f9",
    );
  });

  it("rejects a combo with no modifier -- would fire on every ordinary keypress", () => {
    expect(buildHotkeyCombo({ key: " ", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false })).toBeNull();
  });

  it("returns null while only a modifier is held (nothing to record yet)", () => {
    expect(
      buildHotkeyCombo({ key: "Control", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }),
    ).toBeNull();
  });

  it("returns null for an unsupported key even with a modifier held", () => {
    expect(
      buildHotkeyCombo({ key: "F13", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }),
    ).toBeNull();
  });
});

describe("formatHotkeyCombo", () => {
  it("title-cases each part for display", () => {
    expect(formatHotkeyCombo("ctrl+shift+space")).toBe("Ctrl+Shift+Space");
  });

  it("renders the Windows-key modifier as 'Win'", () => {
    expect(formatHotkeyCombo("win+f9")).toBe("Win+F9");
  });
});

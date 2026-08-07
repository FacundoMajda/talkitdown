import { describe, expect, it } from "vitest";
import { clampToArea } from "./overlay";

const AREA = { x: 0, y: 0, width: 1920, height: 1080 };
const SIZE = { width: 420, height: 110 };

describe("clampToArea -- keeps a saved overlay position reachable after a monitor/resolution change", () => {
  it("leaves an already-in-bounds position untouched", () => {
    expect(clampToArea(800, 900, AREA, SIZE)).toEqual({ x: 800, y: 900 });
  });

  it("pulls a position back on-screen when it's off the left/top edge", () => {
    expect(clampToArea(-500, -500, AREA, SIZE)).toEqual({ x: 0, y: 0 });
  });

  it("pulls a position back on-screen when it's off the right/bottom edge", () => {
    expect(clampToArea(3000, 2000, AREA, SIZE)).toEqual({
      x: AREA.width - SIZE.width,
      y: AREA.height - SIZE.height,
    });
  });
});

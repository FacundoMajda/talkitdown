// Floating always-on-top status overlay window. Bottom-center of the primary
// display by default, sized/positioned in the same spirit as
// apps/tui/overlay.py's Qt card, but as a plain second BrowserWindow —
// Electron doesn't need a separate process for this the way the TUI's
// Qt-vs-asyncio conflict forced. Reuses the one existing engine child
// process; main.ts broadcasts engine stdout to every window, this one
// included. Draggable (OverlayApp.tsx opts its root into
// `-webkit-app-region: drag`) with the moved-to position persisted here so a
// user who's repositioned it doesn't find it reset on next launch.
import { app, BrowserWindow, screen } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Sized for the widest capsule state (the "listening" pill, 320px) plus
// headroom for the spring's overshoot past its target -- see OverlayApp.tsx.
const WIDTH = 420;
const HEIGHT = 110;
const BOTTOM_MARGIN = 48;

function positionFile(): string {
  return path.join(app.getPath("userData"), "overlay-position.json");
}

function readSavedPosition(): { x: number; y: number } | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(positionFile(), "utf-8"));
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as { x?: unknown }).x === "number" &&
      typeof (parsed as { y?: unknown }).y === "number"
    ) {
      return parsed as { x: number; y: number };
    }
  } catch {
    // No saved position yet, or the file is corrupt -- default position below.
  }
  return null;
}

function savePosition(x: number, y: number): void {
  try {
    writeFileSync(positionFile(), JSON.stringify({ x, y }));
  } catch {
    // Best-effort only -- losing a saved drag position isn't worth surfacing.
  }
}

export function createOverlayWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay();
  const saved = readSavedPosition();
  const x = saved?.x ?? Math.round(workArea.x + (workArea.width - WIDTH) / 2);
  const y = saved?.y ?? workArea.y + workArea.height - HEIGHT - BOTTOM_MARGIN;

  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // "screen-saver" level keeps it above other always-on-top windows too.
  win.setAlwaysOnTop(true, "screen-saver");

  win.on("moved", () => {
    const [movedX = 0, movedY = 0] = win.getPosition();
    savePosition(movedX, movedY);
  });

  if (OVERLAY_WINDOW_VITE_DEV_SERVER_URL) {
    void win.loadURL(`${OVERLAY_WINDOW_VITE_DEV_SERVER_URL}/overlay.html`);
  } else {
    void win.loadFile(path.join(__dirname, `../renderer/${OVERLAY_WINDOW_VITE_NAME}/overlay.html`));
  }

  return win;
}

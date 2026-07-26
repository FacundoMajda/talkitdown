// Floating always-on-top status overlay window. Bottom-center of the primary
// display, sized/positioned in the same spirit as apps/tui/overlay.py's Qt
// card, but as a plain second BrowserWindow — Electron doesn't need a
// separate process for this the way the TUI's Qt-vs-asyncio conflict forced.
// Reuses the one existing engine child process; main.ts broadcasts engine
// stdout to every window, this one included.
import { BrowserWindow, screen } from "electron";
import path from "node:path";

const WIDTH = 360;
const HEIGHT = 90;
const BOTTOM_MARGIN = 48;

export function createOverlayWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay();

  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    x: Math.round(workArea.x + (workArea.width - WIDTH) / 2),
    y: workArea.y + workArea.height - HEIGHT - BOTTOM_MARGIN,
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

  if (OVERLAY_WINDOW_VITE_DEV_SERVER_URL) {
    void win.loadURL(`${OVERLAY_WINDOW_VITE_DEV_SERVER_URL}/overlay.html`);
  } else {
    void win.loadFile(path.join(__dirname, `../renderer/${OVERLAY_WINDOW_VITE_NAME}/overlay.html`));
  }

  return win;
}

// Entrypoint: wires window + overlay + engine + ipc + tray together.
import { app, BrowserWindow } from "electron";
import started from "electron-squirrel-startup";
import { EngineProcess } from "./engine";
import { forwardEngineMessage, registerIpcHandlers } from "./ipc";
import { createOverlayWindow } from "./overlay";
import { createTray } from "./tray";
import { checkForUpdates } from "./updater";
import { createMainWindow } from "./window";

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: ReturnType<typeof createTray> | null = null;
// Set only by the real quit path (tray "Quit", OS shutdown) -- lets the
// main window's own "close" handler tell a real quit apart from the user
// just closing the window, which should hide it into the tray instead.
let isQuitting = false;

// One engine child process for the whole app; broadcast its stdout to every
// window (main + overlay) rather than spawning a second engine per window.
const engine = new EngineProcess((message) => {
  for (const win of BrowserWindow.getAllWindows()) {
    forwardEngineMessage(win, message);
  }
});

app.on("ready", () => {
  mainWindow = createMainWindow();
  overlayWindow = createOverlayWindow(); // hidden by default; toggled from the tray menu
  tray = createTray(mainWindow, overlayWindow);
  registerIpcHandlers(engine);
  engine.start();
  // mainWindow is the parent for the update-restart dialog — it must exist
  // before the updater can show its native prompt, so this runs after
  // createMainWindow() rather than next to checkForUpdates()'s old position.
  checkForUpdates(mainWindow);

  // The overlay window (and the engine/tray) must keep running even after
  // the main window closes -- this is a tray-resident app, not a
  // close-to-quit one. Closing the main window just hides it; only the
  // tray's own "Quit" (or OS shutdown) actually exits.
  mainWindow.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow?.hide();
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  engine.stop();
  tray?.destroy();
});

app.on("activate", () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  } else {
    mainWindow.show();
  }
});

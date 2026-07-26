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
  checkForUpdates();

  // The overlay window is deliberately kept alive (just hidden) so its
  // status stays live even while the main window is closed. That means
  // `window-all-closed` no longer fires when the user closes just the main
  // window, so quitting on close has to be wired explicitly here instead.
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
});

app.on("window-all-closed", () => {
  engine.stop();
  tray?.destroy();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  engine.stop();
});

app.on("activate", () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow();
  }
});

// Entrypoint: wires window + overlay + engine + ipc + tray together.
import { app, BrowserWindow } from "electron";
import started from "electron-squirrel-startup";
import { appendFileSync } from "node:fs";
import path from "node:path";
import { createDictationPauseController } from "./dictationPause";
import { EngineProcess } from "./engine";
import { forwardEngineMessage, registerIpcHandlers } from "./ipc";
import { registerAiHandlers } from "./ai";
import { createOverlayWindow } from "./overlay";
import { clearSentinel } from "./safeUpdate";
import {
  bootSafeUpdate,
  emitCrashDetected,
} from "./safeUpdateElectron";
import { createTray } from "./tray";
import { checkForUpdates, markCleanExit } from "./updater";
import { createMainWindow } from "./window";

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// This is a tray-resident app -- closing the window doesn't quit it, so a
// second launch (double-clicking the icon again, a Start Menu re-open) would
// otherwise spawn a whole second process: its own engine child, its own
// tray icon, its own overlay window, all duplicated. requestSingleInstanceLock
// makes every launch after the first just hand its argv to the already-
// running instance (via "second-instance" below) and exit immediately.
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: ReturnType<typeof createTray> | null = null;
// Set only by the real quit path (tray "Quit", OS shutdown) -- lets the
// main window's own "close" handler tell a real quit apart from the user
// just closing the window, which should hide it into the tray instead.
let isQuitting = false;

// `dictationPauseRef` breaks the circular dependency between `engine` (whose
// message callback needs to notify the pause controller) and `dictationPause`
// (which needs `engine` to send commands) -- the callback only ever fires
// later, once the app is running, well after `.current` is set below.
const dictationPauseRef: { current?: ReturnType<typeof createDictationPauseController> } = {};

// One engine child process for the whole app; broadcast its stdout to every
// window (main + overlay) rather than spawning a second engine per window.
const engine = new EngineProcess((message) => {
  dictationPauseRef.current?.onEngineMessage(message);
  for (const win of BrowserWindow.getAllWindows()) {
    forwardEngineMessage(win, message);
  }
});

// See dictationPause.ts -- pauses Dictate's mic capture while the main
// window is hidden/minimized, resumes the same session when it's shown
// again. Scoped to Dictate only; Transcribe keeps running in the background.
const dictationPause = createDictationPauseController(engine);
dictationPauseRef.current = dictationPause;

app.on("ready", () => {
  // Crash sentinel: must be written BEFORE any async work (window
  // construction, engine.start) so a crash in any of those still leaves
  // it on disk for the next launch to find. bootSafeUpdate() also tells
  // us whether the previous launch ended cleanly, so we can push the
  // recovery banner to the renderer as soon as the window is up.
  const bootState = bootSafeUpdate();

  mainWindow = createMainWindow();

  // Pipe renderer console.error/warn to a file so we can debug
  // white-screen / runtime crashes without requiring DevTools.
  const rendererLogPath = path.join(app.getPath("userData"), "renderer-errors.log");
  mainWindow.webContents.on("console-message", (_event, level, message) => {
    // level 0=info, 1=warning, 2=error
    if (level >= 1) {
      const line = `${new Date().toISOString()} [${level === 2 ? "ERROR" : "WARN"}] ${message}\n`;
      try { appendFileSync(rendererLogPath, line); } catch { /* ignore */ }
    }
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    const line = `${new Date().toISOString()} [CRASH] reason=${details.reason} exitCode=${details.exitCode}\n`;
    try { appendFileSync(rendererLogPath, line); } catch { /* ignore */ }
  });

  overlayWindow = createOverlayWindow();
  tray = createTray(mainWindow!, {
    showMainWindow: () => {
      mainWindow!.show();
      mainWindow!.focus();
    },
    toggleOverlay: () => {
      if (!overlayWindow) return;
      if (overlayWindow.isVisible()) {
        overlayWindow.hide();
      } else {
        overlayWindow.show();
      }
    },
  }, engine);
  registerIpcHandlers(
    engine,
    mainWindow,
    (message) => dictationPause.onCommand(message),
    // 0.5.4: when the renderer changes the saved LLM key, push it into
    // the running engine so the next summarize() uses it without waiting
    // for a respawn.
    () => engine.pushLlmKey(),
  );
  // Vercel AI SDK: LLM operations run in the Electron main process,
  // not in the Python engine. Provides streaming chat, summarize, and
  // health checks via IPC.
  registerAiHandlers(() => mainWindow);
  engine.start();

  if (bootState.previousSessionCrashed && mainWindow) {
    const win = mainWindow;
    // Fire on ready-to-show so the renderer is mounted before it
    // receives the event. Otherwise the React reducer might miss it.
    win.once("ready-to-show", () => emitCrashDetected(win));
  }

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

  // The overlay's whole reason to exist is standing in for the main window
  // once it's out of view -- so it shows the instant the window actually
  // goes away (closed to tray, minimized) and gets out of the way again the
  // moment the window is back, rather than needing a separate manual
  // toggle for what should just follow the window automatically. The tray
  // menu's own manual toggle still works on top of this for whoever wants
  // the overlay pinned regardless.
  mainWindow.on("hide", () => {
    overlayWindow?.show();
    dictationPause.pause();
  });
  mainWindow.on("minimize", () => {
    overlayWindow?.show();
    dictationPause.pause();
  });
  mainWindow.on("show", () => {
    overlayWindow?.hide();
    dictationPause.resume();
  });
  mainWindow.on("restore", () => {
    overlayWindow?.hide();
    dictationPause.resume();
  });
});

// The second (rejected) launch's argv/cwd arrive here -- respond by
// surfacing the *existing* window instead of leaving the user thinking
// their second launch attempt did nothing.
app.on("second-instance", () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.on("before-quit", () => {
  isQuitting = true;
  markCleanExit();
  // Clear the crash sentinel so the next launch is not falsely flagged
  // as a crash recovery. before-quit is the only path that fires for
  // every clean exit (tray Quit, OS shutdown, update install).
  clearSentinel(app.getPath("userData"));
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

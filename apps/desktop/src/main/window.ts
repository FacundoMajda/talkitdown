// BrowserWindow creation/lifecycle.
import { BrowserWindow, Menu } from "electron";
import path from "node:path";
import { resolveIconPath } from "./icon";

export function createMainWindow(): BrowserWindow {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    // Wider, shorter proportions than before -- a sidebar wants the extra
    // horizontal room, and this is closer to Granola's own aspect ratio.
    width: 1360,
    height: 820,
    minWidth: 860,
    minHeight: 600,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }

  return win;
}

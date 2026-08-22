// BrowserWindow creation/lifecycle.
import { BrowserWindow, Menu, shell } from "electron";
import path from "node:path";
import { resolveIconPath } from "./icon";

export function createMainWindow(): BrowserWindow {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    // Wider, shorter proportions than before -- a sidebar wants the extra
    // horizontal room, and this is a wider aspect ratio overall.
    width: 1360,
    height: 820,
    minWidth: 860,
    minHeight: 600,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // TDK-002: Block in-app navigation and external window creation.
  // Any link clicked inside the renderer opens in the system browser,
  // never inside the same BrowserWindow that holds the IPC bridge.
  win.webContents.on("will-navigate", (event, url) => {
    event.preventDefault();
    shell.openExternal(url);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }

  return win;
}

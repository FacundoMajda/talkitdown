// Tray icon/menu.
import { Tray, Menu, nativeImage, type BrowserWindow } from "electron";
import { resolveIconPath } from "./icon";

export function createTray(window: BrowserWindow, overlayWindow: BrowserWindow): Tray {
  const tray = new Tray(nativeImage.createFromPath(resolveIconPath()));
  tray.setToolTip("talkitdown");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Show",
        click: () => {
          window.show();
          window.focus();
        },
      },
      {
        label: "Toggle status overlay",
        click: () => {
          if (overlayWindow.isVisible()) {
            overlayWindow.hide();
          } else {
            overlayWindow.show();
          }
        },
      },
      { type: "separator" },
      { label: "Quit", role: "quit" },
    ]),
  );
  return tray;
}

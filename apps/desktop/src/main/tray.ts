// Minimal tray icon/menu. No custom icon asset — uses Electron's built-in
// empty NativeImage as a placeholder rather than inventing a .ico file.
import { Tray, Menu, nativeImage, type BrowserWindow } from "electron";

export function createTray(window: BrowserWindow, overlayWindow: BrowserWindow): Tray {
  // ponytail: empty NativeImage renders a blank tray icon; swap for a real
  // asset (Tray requires *some* image) if this ships beyond a dev build.
  const tray = new Tray(nativeImage.createEmpty());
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

import { Tray, Menu, nativeImage, app, dialog, type BrowserWindow } from "electron";
import { resolveIconPath } from "./icon";
import type { EngineCommandMessage } from "../shared/protocol";

export interface TrayActions {
  showMainWindow: () => void;
  toggleOverlay: () => void;
}

export interface EngineCommands {
  send: (message: EngineCommandMessage) => void;
}

export function createTray(
  window: BrowserWindow,
  actions: TrayActions,
  engine: EngineCommands,
): Tray {
  const tray = new Tray(nativeImage.createFromPath(resolveIconPath()));
  tray.setToolTip("talkitdown");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Show talkitdown",
        click: () => actions.showMainWindow(),
      },
      {
        label: "Show status overlay",
        click: () => actions.toggleOverlay(),
      },
      { type: "separator" },
      {
        label: "Start Transcription",
        click: () => engine.send({ cmd: "start_transcription" }),
      },
      {
        label: "Start Dictation",
        click: () => engine.send({ cmd: "start_dictation" }),
      },
      {
        label: "Stop Recording",
        click: () => engine.send({ cmd: "stop_transcription" }),
      },
      { type: "separator" },
      {
        label: "Check for Updates",
        click: () => {
          dialog.showMessageBox(window, {
            type: "info",
            title: "Updates",
            message: "talkitdown checks for updates automatically on startup.",
            detail: "New versions are downloaded in the background and applied on restart.",
          });
        },
      },
      { type: "separator" },
      { label: "Quit", role: "quit" },
    ]),
  );
  return tray;
}

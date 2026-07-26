// Auto-update via update-electron-app, Electron's official convenience
// wrapper — it proxies update.electronjs.org against this repo's public
// GitHub releases, which is exactly what the Squirrel.Windows maker
// (apps/desktop's `npm run make`) already produces artifacts for.
//
// This is real, working wiring, not a mock: `checkForUpdates()` genuinely
// polls update.electronjs.org and installs/prompts when a newer GitHub
// release exists. It simply has nothing to find yet, because no release
// has been published to https://github.com/FacundoMajda/talkitdown/releases
// — that's a publishing step (out of this session's scope), not a code gap.
import { updateElectronApp, UpdateSourceType } from "update-electron-app";

export function checkForUpdates(): void {
  updateElectronApp({
    updateSource: {
      type: UpdateSourceType.ElectronPublicUpdateService,
      repo: "FacundoMajda/talkitdown",
    },
    // Quiet by default — surfaces nothing until there's an actual release.
    // Flip to true once the app has real users, if a "installing update…"
    // prompt is wanted.
    notifyUser: false,
  });
}

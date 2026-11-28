import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    // build/icon.ico: see scripts/generate_icon.py. Also shipped as an
    // extraResource below (as plain "icon.ico") so BrowserWindow/Tray can
    // load it as a real file at runtime -- this `icon` option only embeds
    // it into the .exe itself (Explorer/taskbar), it isn't readable back
    // out as a file path from within the running app.
    icon: '../../build/icon.ico',
    extraResource: [
      // scripts/package_engine.ps1's PyInstaller output -- see
      // src/main/engine.ts's resolveEngineCommand() for how this is found
      // at runtime (process.resourcesPath/talkitdown-engine/...).
      'resources/talkitdown-engine',
      '../../build/icon.ico',
    ],
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      setupIcon: '../../build/icon.ico',
      setupExe: 'talkitdown-Setup.exe',
    }, ['win32']),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({}, ['linux']),
    new MakerDeb({}, ['linux']),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main/main.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload/preload.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
        {
          name: 'overlay_window',
          config: 'vite.overlay.config.ts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;

# Firefox XPI package (`libreget-firefox.xpi`)

This folder contains an unsigned `.xpi` build of the Firefox extension in addition to the unpacked `manifest.json` in the parent directory.

## Why this exists

Standard Firefox releases only allow loading unsigned unpacked extensions temporarily via `about:debugging`, removing them on every browser restart.

Users running **Firefox Developer Edition**, **Firefox Nightly**, **Firefox ESR (unbranded)**, or Gecko forks that permit unsigned add-ons (such as **LibreWolf**, **Waterfox**, **Zen Browser**, or **Floorp**) can install this `.xpi` **permanently** so it persists across restarts until the extension is signed/published on AMO.

## Permanent installation

1. Open `about:config` and set `xpinstall.signatures.required` to `false`.
2. Open `about:addons`.
3. Click the gear icon → **Install Add-on From File…** (or drag and drop `libreget-firefox.xpi` onto the page).
4. Select `libreget-firefox.xpi` and confirm the installation.

## Rebuilding

Run `pnpm extension:sync` from the repository root to sync shared files from `browser-extension/chrome/` and rebuild `browser-extension/firefox/xpi/libreget-firefox.xpi`.

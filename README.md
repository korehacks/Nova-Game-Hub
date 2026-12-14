# Nova Game Hub

A desktop game launcher with a console-inspired, PS5-like interface built with Electron + React. It shows only the Steam games installed on this PC, while the Store is a native in-app browser for all of Steam.

> This is an original design inspired by modern console UIs. It does not include Sony branding, logos, or copyrighted artwork.

## Features

- Full-screen, frameless console UI with PS5-style focus rings and synthesized UI sounds
- Games screen shows **only installed Steam games**, with hero art and a recent-games strip
- Library screen lists installed games with cover art and filtering
- Native in-app Steam Store: browse specials, top sellers, new releases, and coming soon
- Native Steam search across the whole catalogue, with prices, metadata, screenshots, and an in-app About section
- Downloads screen tracks Steam installs/updates live from `appmanifest_*.acf` (bytes and percentage)
- Install starts `steam://install/<appid>`; Steam performs the transfer while Nova shows progress
- Buying is the only action that leaves Nova, opening the Steam client purchase page
- Launch via `steam://rungameid/<appid>`
- Full keyboard navigation and gamepad support (DualSense / DualShock / Xbox, standard mapping)
- Local Steam detection on Windows, macOS, and Linux, across all library folders
- Falls back to demo data when Steam is not installed

## Controls

| Action | Keyboard | Controller |
| --- | --- | --- |
| Navigate | Arrow keys | D-Pad / left stick |
| Select | Enter | Cross / A |
| Back | Esc | Circle / B |
| Install | I | Square / X |
| Open Steam page | — | Triangle / Y |
| Switch tabs | G / L / S / D | L1 / R1 |
| Search Steam | / | Use the Store search field |
| Fullscreen | F11 | — |

## Run locally

Node.js 18+ is required.

```powershell
npm install
npm run dev
```

`npm run dev` starts Vite on `http://localhost:5173` and then opens Electron.

For a production-style run:

```powershell
npm run build
npm start
```

## Notes

- The Steam scan reads local metadata only: app ID, name, install directory, library folder, and download byte counters.
- The Store uses Steam's public store APIs (`featuredcategories`, `storesearch`, `appdetails`) through the Electron main process, with caching.
- “Install” opens `steam://install/<appid>`; Steam handles the download and Nova polls the manifests to display live progress.
- “Buy” opens `steam://store/<appid>` in the Steam client. “Steam page” opens the web store in the default browser.
- Store artwork and screenshots are loaded from Steam's CDN.

## Project structure

```text
electron/
  main.cjs       # Electron window, Steam discovery, install tracking, store APIs, IPC
  preload.cjs    # Safe API bridge to renderer
src/
  App.jsx        # UI views, navigation, gamepad handling, sounds
  data.js        # Demo fallback data
  styles.css     # Console-inspired theme
```

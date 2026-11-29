# Moonflower interface refinement

## Navigation and visual design

The two adjacent navigation areas are now a single sidebar. Tonight, Library, Albums, Artists, Search and Open Music are directly accessible; More retains the other music views and existing navigation customization. Playlists retain creation, importing, smart playlists, ordering and drag/drop handlers. Spotify and YouTube have expandable shelves. Eclipse, Settings and the existing account/profile controls sit at the bottom.

The sidebar collapses to named, tooltipped icons and retains the existing optional view-state persistence. Its body scrolls in short windows, its existing freeform resize control still works, and the player remains anchored to the window. At 1280 pixels wide the default navigation uses 232 pixels instead of the previous 276, returning 44 pixels to the page. Existing routes, upstream attribution and licenses are retained.

The visual treatment uses Moonflower's existing midnight/lavender palette, native macOS system typography, readable labels, quieter separators and consistent preference rows. Home tabs wrap when the Now Playing panel narrows the page; decorative artwork yields to content. The player keeps its existing functional layout and improved seek control. Light-mode navigation and playback controls now follow theme colors correctly. CSS motion reductions continue to respect the system preference.

## Eclipse settings

The sidebar's Eclipse label opens `/eclipse`, which contains six groups: General; Scenes & presets; Lyrics & animation; Audio reactivity; Performance & quality; Desktop & display. Every existing setting remains available and retains the existing `moonflower-eclipse` preference record. Opening or editing this page never starts Eclipse. Start/Stop is an explicit action, available from the page and sidebar, including a stop control for desktop mode. Disabling Eclipse closes an active environment.

## Durable library ordering

Library ordering is now stored in the normal application settings database as `library_sort` and `library_folder_sort`. These preferences persist independently of the optional “remember views” feature. Existing saved library ordering is migrated when a database preference does not yet exist. The default is newest date added for the song library and album order for folder tracks. Save failures are shown in the library.

The library exposes title, artist, album, date added, duration, filename, track number and play count, with an explicit direction button. Filename ordering uses the basename, including Windows paths. Backend SQL accepts only trusted sort expressions and adds deterministic tie breakers for paginated results. Album/artist sorting keeps numbered album tracks together. Unknown track numbers follow numbered ones. Folder names/hierarchy remain separate; manual playlists and album-detail ordering are unchanged. Folder track header sorting uses the same durable folder preference instead of a temporary override. Rescans do not reset either preference.

## General settings

Playback, Library, Addons, Appearance, Integrations, Touch & privacy, Storage & data, and About are separate categories. Eclipse is no longer embedded above every category. Existing settings, search and autosave remain. Touch & privacy keeps haptic feedback; its diagnostics preview and report download are behind a closed Advanced / Diagnostics disclosure.

## Verification

- Full public-checkout Node suite: **1,595 passed, 0 failed, 10 skipped** (1,605 total).
- Production frontend build passed. Electron source syntax validation passed for 243 files.
- New SQLite tests check both directions of every exposed sort, filename extraction, invalid-input rejection, album track ordering, reopening the database and simulated rescanning.
- Actual isolated macOS app restart restores both sort selectors/directions and Eclipse selections. The same UI test checks actual visible track ordering, rescans, navigation, playlist creation/duplicate entries, diagnostics preview, light/dark appearance, named collapsed icons and stable player geometry.
- Actual Electron mouse input drags the existing sidebar resize handle from 232 to 272 pixels.
- Captured and inspected real UI at **960×640, 1280×800 and 1600×1000**, plus the narrow space remaining with Now Playing open. Geometry checks find no horizontal overflow or clipped visible controls in Home, Library, Eclipse and Settings, and check the general settings categories at the narrowest page width.
- Earlier beta regression suite passes: lyrics-first expansion with LRC, enhanced LRC and plain text; synchronized progression; short/long seek ranges; actual 12-second and 20-minute audio while paused/playing; real mouse capture outside the seek target.
- The new explicit Start control opens native fullscreen; Escape closes it. Desktop mode opens without fullscreen and the sidebar stop control closes it.
- The actual Cocoa presentation probe still passes repeated entry/exit, renderer crash, native closure, app quit and forced termination preference checks. The previous Dock restoration code is unchanged.
- Only fixture data and dedicated isolated profiles were used. No installed app, production library or user account was changed. No DMG or release was published.

Run the desktop checks with Node 22.12 or later and installed dependencies:

```sh
node --test scripts/*.test.cjs scripts/*.test.mjs
node scripts/check-electron-syntax.cjs
node node_modules/vite/bin/vite.js build
node scripts/launch-isolated.cjs --outer-sandbox-only --test=interface
node scripts/launch-isolated.cjs --outer-sandbox-only --test=interface-restart
node scripts/launch-isolated.cjs --outer-sandbox-only --test=beta
```

The graphical tests require a macOS login session. Full-resolution captures and raw receipts stay in the dedicated sandbox. Selected, resized captures are in [screenshots/interface-refinement](screenshots/interface-refinement/README.md); they are real app captures, not mockups.

Remaining manual acceptance: signed-in Spotify/YouTube accounts, physical Force Touch hardware, VoiceOver, multi-monitor Spaces and Finder desktop compositing. The source has not been rebuilt into or accepted as a new DMG. Existing beta signing/notarization status is unchanged.

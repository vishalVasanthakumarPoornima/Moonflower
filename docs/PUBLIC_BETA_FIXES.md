# Public beta fixes: Dock, lyrics expansion, seeking

## Causes and fixes

- **Dock:** Eclipse entered Electron's macOS simple fullscreen, which saves Cocoa presentation options and sets `AutoHideDock | AutoHideMenuBar`. Destroying the window directly bypassed the explicit fullscreen exit that restores those options. A real Cocoa probe reproduced baseline `0` becoming stale `5` after the old destruction sequence. All Eclipse-owned destruction paths now leave simple fullscreen first, including replacement, IPC close, renderer crash, owner destruction/crash, display removal and app quit. Native close/Escape also restore before destruction. Failed loads are cleaned up. Desktop windows retain their original desktop type and never enter fullscreen. No Dock preferences are read or written by application code; the test reads the autohide preference for comparison only.
- **Expand Lyrics:** App's lazy fullscreen-player gate watched only `showFullscreen`, although the player supports either `showFullscreen` or `showLyricsFullscreen`. Opening lyrics first never mounted it. The gate now watches both. The existing shared lyrics view continues using current track and playback progress. Its close control also has an accessible name.
- **Seeking:** The player bar used a four-pixel mouse-only target, clipped its thumb and handled release only inside that target. Replaced it with a shared seek control using a 28-pixel hit area, pointer capture, cancellation cleanup and a thin four-pixel rail. Fullscreen reuses the control while retaining its existing rail thickness and color. Clicking seeks immediately; dragging follows outside the target. Shift-drag reduces movement tenfold, arrow keys move one second (Shift: 0.1 second), Page keys ten seconds, Home/End to bounds. Live radio remains disabled. Seeking uses the existing playback/casting store action and preserves play/pause state.

## Verification

- Full Node suite: **1,591 passed, 0 failed, 10 skipped** (1,601 total).
- Electron syntax check: **242 files passed**.
- Production Vite frontend build passed. No release bundle or DMG was published.
- Actual macOS Electron/Cocoa probe: reproduced the old stale-presentation bug; verified ten entry/exit cycles, native window closure, renderer crash, desktop window creation, owner destruction, quit cleanup and actual application termination. Original presentation flags restored to baseline. Forced `SIGKILL` left the Dock autohide preference unchanged.
- Isolated actual app UI: Expand Lyrics works before ever opening fullscreen; two songs, LRC/enhanced LRC/plain text, synchronized active-line progression, position continuity, Escape and close button. Seek component checks use 12-second and two-hour ranges, fine dragging, cancellation and keyboard precision. Actual 12-second and 20-minute WAV playback seeks while playing and paused. Electron mouse input verifies the larger target and pointer capture while dragging outside it.
- Fixture data and native probe artifacts stay outside committed source. No production library/settings were used.

## Reproduce

Use Node 22.12 or later with installed project dependencies:

```sh
node --test scripts/*.test.cjs scripts/*.test.mjs
node scripts/check-electron-syntax.cjs
node node_modules/vite/bin/vite.js build
node scripts/launch-isolated.cjs --outer-sandbox-only --test=beta
node scripts/eclipse-macos-regression.cjs /path/to/electron/headers/include/node
```

The last two checks require macOS and a graphical login session; the Cocoa probe also needs Xcode command-line tools and headers matching the installed Electron version. The UI harness uses the existing dedicated sandbox and generated media. The native harness uses a fresh temporary profile and a read-only test addon, then forcibly terminates its own test process.

Physical pointer/touch hardware, multiple-monitor Spaces transitions, Finder desktop compositing and visual Dock reappearance after an OS force quit still warrant human acceptance. Automated native checks establish presentation flags and preference preservation; they do not establish those visual observations or behavior on every supported macOS version. The new source has not been verified in a newly packaged DMG.

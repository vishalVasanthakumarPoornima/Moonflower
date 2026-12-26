<p align="center"><img src="public/moonflower.png" width="112" alt="Moonflower"></p>

# Moonflower

A free Apple Silicon music player with a celestial listening studio and real music-reactive Eclipse experiences. Bring your local music, build lasting playlists, follow synchronized lyrics, and listen offline.

**Moonflower is an independently developed fork of [Lokal](https://github.com/lokal-music/desktop), not an official Lokal release.** Lokal's MIT license and copyright are preserved.

## Library tools

Click a track column to sort, drag a divider to resize and use **Columns → Reset to defaults** to restore the layout. Quality sorts by bitrate. Browse folders opens first. Use **Edit info** or **Metadata Check** to review embedded tags, file names and album artwork. See [file support, bulk editing and undo](docs/METADATA.md).

## Download and install

**Moonflower 14.5.0 Beta 1** includes the Apple Silicon DMG, SHA-256 checksums, the Moonlit Glass visual pack, and the corresponding-source archive. [Download the ARM64 DMG](https://github.com/vishalVasanthakumarPoornima/Moonflower/releases/download/v14.5.0-beta.1/Moonflower-14.5.0-arm64.dmg) · [Release notes and assets](https://github.com/vishalVasanthakumarPoornima/Moonflower/releases/tag/v14.5.0-beta.1)

Moonflower uses FFmpeg under LGPL 2.1 or later. The release supplies its corresponding source alongside libvips and other third-party sources. [Third-party licensing](THIRD_PARTY.md)

Requires an **Apple Silicon Mac and macOS 13 Ventura or later**. Testing uses macOS 27.2; older supported systems have not all been physically tested. Intel, Windows and Linux are not release targets.

1. Download the official DMG, compare its SHA-256 with the release checksum, and open it in Finder.
2. Drag **Moonflower.app** to **Applications**, then eject the disk image.
3. Open Moonflower from Applications.
4. If macOS blocks the unnotarized app and you trust the download, use **System Settings → Privacy & Security → Open Anyway** and confirm.
5. Choose a music folder and start listening.

After an upgrade, macOS may ask Moonflower to access its existing **Moonflower Safe Storage** Keychain item. If the prompt matches the verified app you just opened, choose **Allow** or **Allow Once**. [Installation and Keychain details](INSTALL.md)

No Terminal, Node.js, Homebrew, Python, subscription, API key or separately installed audio tool is needed for basic playback. Moonflower keeps its preferences/database separate from Lokal and does not replace Lokal.

This build is **ad-hoc signed, without Developer ID signing or notarization**. Apple has not verified its developer identity or performed notarization checks. Opening it is your security decision. Never disable macOS security globally. Malware, damaged-app or corrupted-download warnings require investigation; Open Anyway is not a universal fix. See [installation and troubleshooting](INSTALL.md) and [Apple's guidance](https://support.apple.com/102445).

## Your music, your space

- Local playback, lossless FLAC, scanning with progress/cancel/retry, search and persistent playlists with duplicate occurrences.
- Queue, seeking, synchronized lyrics, artwork and listening panels.
- Dark, Light and macOS-following System appearance, keyboard focus and Reduced Motion.
- Native macOS window controls and supported media/menu-bar transports.
- Optional Open Music downloads with explicit license review and attribution. Local listening needs no account or network connection.

### Eclipse

- **Celestial Orbit:** rotating sleeve, actual audio-reactive circular spectrum and atmospheric celestial layers.
- **Lyric Theater:** animated synchronized lyrics, actual word timestamps when available, line timing otherwise, and a labeled static excerpt for untimed text.
- **Eclipse Fusion:** lyrics, sleeve, spectrum and reactive lighting in one composition.

Choose scene, sensitivity, lighting, motion, detail, 30/60 FPS and battery saving in Settings. Escape, the on-screen Exit button or the main Eclipse button closes the visual window without stopping playback. Effects analyze existing playback; they do not use a microphone or simulated music responses.

### New in 14.4.1

- Eclipse fades its controls and pointer after three seconds by default. Use Eclipse Settings to change the delay or turn auto-hide off. Lyrics, artwork and the scene stay visible.
- A single Command+Q completes shutdown from the player or fullscreen Eclipse. Closing a window still follows your close-to-tray or menu-bar settings.

### New in 14.4

- **Eclipse 3D** adds three real-time WebGL environments. Use **Background** in fullscreen to switch between Umbra Garden, Penumbra Passage, Astral Tide, the cinematic sequence, and installed packs. Movement and lighting follow decoded audio even at zero player volume. Pause lets the scene settle while it stays fullscreen. The celestial sidebar toggle opens or closes Eclipse, and the Eclipse label opens Settings.
- **Lyric Studio** offers distinct animated layouts outside fullscreen. It uses the media clock and the timestamps available in each lyric source.
- **Ambient lighting** can follow local playback on one or several displays. Floating lyrics and lighting are separately controlled.
- **Visual packs** apply downloadable palettes and scene variations to built-in geometry. A verified installed pack opens offline.
- **Title navigation** accepts a phrase as you type, including spaces. Backspace corrects the search and F3 cycles matching tracks in the current list. Press Enter to play the highlighted result from the library, a folder or a playlist.

### Screenshots

![Umbra Garden in fullscreen with synchronized word-timed lyrics](docs/screenshots/eclipse-kinetic-14-4.jpg)

![Lyric Studio displaying the Contour style with a demo track](docs/screenshots/lyric-studio-14-4.png)

Captured in Moonflower 14.4 during development using demo material.

## Limits and privacy

Desktop-background Eclipse is **experimental**: Finder wallpaper and Spaces can obscure it. Fullscreen is the primary experience. Cast routes without locally decoded PCM cannot supply a local spectrum. Word timing depends on the lyric source. Native audio output is shared-mode; exclusive/bit-perfect output is not promised.

No paid service is required. Inherited paid/extraction media routes are disabled by the free-only policy; metadata, playlist links and optional integrations are not promises of streaming access. Open Music labels are uploader-supplied: users must review provenance and attribution/share-alike requirements.

Moonflower does not add telemetry or automatically upload your library/diagnostics. Optional lookup, radio, scrobbling, third-party sign-in, remote-control and presence features communicate with their chosen services when enabled/used. Physical media keys, Force Touch, battery/thermal transitions, screen-reader coverage and overnight operation are not all certified by software tests.

## Build from source

Developers need an Apple Silicon Mac, Node.js **22.12+** (tested with 22.22.3), npm, Python **3.11+** for compliance source preparation, and Apple's Xcode Command Line Tools. End users do not need these tools.

```sh
npm exec --yes --package=node-gyp@12.4.0 -- node-gyp install
npm exec --yes --package=node-gyp@12.4.0 -- node-gyp install --target=44.9.1 --dist-url=https://electronjs.org/headers --devdir="$HOME/.electron-gyp"
npm ci
npx --no-install install-electron
python3 scripts/prepare-release-compliance.py
npm run package:moonflower
```

The compliance preparation downloads pinned third-party source/build inputs for redistribution (several hundred MB); Python is only a source-build prerequisite. Alternatively extract the release's corresponding-source archive into `release-moonflower/corresponding-source/` with its outer directory removed. The package script verifies those source hashes and strict notice coverage, then builds native audio/haptics, renderer, notices, ARM64 app and ad-hoc-signed DMG in `release-moonflower/`. macOS's built-in signing/image tools are used; no paid developer account is needed. LGPL components can be modified/replaced and rebuilt through the same process.

```sh
node --test scripts/*.test.mjs scripts/*.test.cjs
node scripts/check-electron-syntax.cjs
```

The macOS integration harness uses owned generated audio and OS isolation. It is not part of normal startup. Generate its documented fixtures before running it; never use personal music/databases as test inputs.

## License, provenance and contributions

Moonflower and inherited Lokal source use the [MIT license](LICENSE); dependencies/assets retain their own terms. See [third-party information](THIRD_PARTY.md), [provenance](PROVENANCE.md) and the historical [upstream README](docs/UPSTREAM_README.md). Upstream documentation is not a Moonflower feature/support claim.

Use **Settings → About → Open GitHub Issues** to report a reproducible Moonflower bug or request a feature. Include the app version, macOS version, Mac model and steps. [Moonflower Issues](https://github.com/vishalVasanthakumarPoornima/Moonflower/issues) Do not upload music, databases, credentials or raw private logs. See [contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md).

After 14.4, Moonflower is in maintenance mode. Updates focus on bug fixes, compatibility, and security.

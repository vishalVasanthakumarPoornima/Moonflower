# Install Moonflower

Requires an Apple Silicon Mac with macOS 13 Ventura or later. Download the beta from the [official GitHub Release](https://github.com/vishalVasanthakumarPoornima/Moonflower/releases/tag/v14.3.1-beta.1).

1. Download **Moonflower-14.3.1-arm64.dmg**, the recommended release asset.
2. Open the DMG in Finder.
3. Drag **Moonflower.app** onto **Applications**. Keep Lokal.app separately.
4. Eject the disk image and open Moonflower from Applications.
5. If macOS blocks this unnotarized app, and you trust its source, open **System Settings → Privacy & Security**, choose **Open Anyway** for Moonflower, and confirm. Managed Macs may disallow this exception.
6. On a first install, choose a music folder or explore first and add one later in Library.

To upgrade, quit Moonflower, then replace the app in Applications with the new copy from the DMG. The library, playlists and preferences are stored separately from the application bundle.

No developer tools, Terminal, subscription or API key are needed for local listening. Preferences, database, caches and logs are separate under your Library/Application Support/Moonflower folder. Music files are not moved automatically.

## First-launch security

The release uses ad-hoc signing, without Developer ID signing or notarization. Apple has not authenticated the developer identity or performed notarization checks. An exception is controlled by you and carries additional risk. Never disable Gatekeeper or System Integrity Protection globally; no quarantine-removal command is part of installation.

Open Anyway does not fix malware, tampering, corruption or every launch error. If the app is reported damaged, unsafe or malicious, stop, verify the source and published checksum, download a fresh copy and report the exact warning. Do not bypass a malware warning. See [Apple's explanation](https://support.apple.com/102445).

The DMG contains the complete standalone app and an Applications shortcut. Basic playback is independent of a source checkout and optional online tools/accounts.

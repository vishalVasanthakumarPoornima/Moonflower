# Install Moonflower

Requires an Apple Silicon Mac with macOS 13 Ventura or later. Download the beta from the [official GitHub Release](https://github.com/vishalVasanthakumarPoornima/Moonflower/releases/tag/v14.4.1-beta.1).

1. Download **Moonflower-14.4.1-arm64.dmg** and **Moonflower-14.4.1-SHA256SUMS.txt**. Compare the DMG's SHA-256 with the published value. In Terminal, run `shasum -a 256 Moonflower-14.4.1-arm64.dmg` from the download folder.
2. Open the DMG in Finder.
3. Drag **Moonflower.app** onto **Applications**. Keep Lokal.app separately.
4. Eject the disk image and open Moonflower from Applications.
5. If macOS blocks this unnotarized app, dismiss the first alert. If you trust the verified download, open **System Settings → Privacy & Security**, choose **Open Anyway** for Moonflower, and confirm. Apple makes this option available for about one hour after the blocked attempt. Managed Macs may disallow this exception.
6. On a first install, choose a music folder or explore first and add one later in Library.

To upgrade, quit Moonflower, then replace the app in Applications with the new copy from the DMG. The library, playlists and preferences are stored separately from the application bundle.

No developer tools, Terminal, subscription or API key are needed for local listening. Preferences, database, caches and logs are separate under your Library/Application Support/Moonflower folder. Music files are not moved automatically.

## First-launch security

The release uses ad-hoc signing, without Developer ID signing or notarization. Apple has not authenticated the developer identity or performed notarization checks. An exception is controlled by you and carries additional risk. Never disable Gatekeeper or System Integrity Protection globally; no quarantine-removal command is part of installation.

Open Anyway does not fix malware, tampering, corruption or every launch error. If the app is reported damaged, unsafe or malicious, stop, verify the source and published checksum, download a fresh copy and report the exact warning. Do not bypass a malware warning. See [Apple's explanation](https://support.apple.com/102445).

## Keychain access after an update

When Moonflower needs previously stored credentials, macOS may ask whether the updated app can access **Moonflower Safe Storage**. If you just opened the verified Moonflower app from Applications and the prompt names that item, choose **Allow** or **Allow Once** if offered. macOS may ask for your login Keychain password in its system dialog. If the app or item name differs, or the prompt appears unexpectedly, choose **Deny** or **Don’t Change**. [Apple's Keychain guidance for updated apps](https://support.apple.com/guide/keychain-access/if-a-trusted-app-asks-for-keychain-access-kyca1331/mac)

The DMG contains the complete standalone app and an Applications shortcut. Basic playback is independent of a source checkout and optional online tools/accounts.

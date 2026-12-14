# Discord Rich Presence

Discord uses the registered application name for the Listening status. The previous application ID, `1473597925581131919`, is registered as Lokal and is no longer used by Moonflower.

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and select **New Application**. Name it **Moonflower**.
2. Under **General Information**, upload Moonflower's icon from `public/branding/Moonflower.iconset/icon_512x512.png` and copy the **Application ID**. Album artwork uses public cover URLs when available and the app's public icon otherwise, so the Rich Presence art catalog is optional.
3. In Moonflower, open **Settings → Integrations → Discord Rich Presence** and paste the Application ID. Open Discord desktop, then choose **Connect** on the Discord card. Start a track and check the profile card. Discord activity sharing must be enabled for other people to see it.
4. For a release that uses this application by default, set `applicationId` in `electron/discord/identity.json` to the verified public Application ID and rebuild. Leave `legacyApplicationId` as-is so older profiles cannot reuse the Lokal identity.

Moonflower uses local Discord IPC. Setup needs the public Application ID. Bot tokens and OAuth client secrets should stay out of the app and repository.

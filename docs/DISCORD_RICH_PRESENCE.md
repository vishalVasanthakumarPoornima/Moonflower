# Discord Rich Presence

Open Discord desktop, then select **Connect** on the Discord card in **Settings → Integrations**. Moonflower uses its built-in Discord application to show **Listening to Moonflower**, along with track details, cover artwork when available, and playback progress.

Moonflower reconnects after it or Discord restarts when **Connect on Startup** is enabled. Select **Disconnect** to clear presence and turn off automatic reconnection. Upgrades keep your existing connection and pause preferences and use the built-in identity for every connection.

Discord's **Activity Privacy** settings control who can see your activity. The integration uses local Discord IPC and needs no Developer Portal setup for listeners.

“Activity accepted by Discord” means the desktop client acknowledged the IPC request. It does not confirm visibility to another person. A rejection or missing acknowledgement triggers a reconnect with the current playback position. If the card is accepted but invisible, check **User Settings → Activity Privacy → Share my activity** and the audience or per-server controls described in [Discord’s Activity Sharing FAQ](https://support.discord.com/hc/en-us/articles/7931156448919-Activity-Sharing-on-Discord-FAQ). Moonflower leaves these preferences alone.

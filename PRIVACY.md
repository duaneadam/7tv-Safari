# Privacy policy

Effective December 27, 2026. This policy covers the 7TV for Safari Mac app and its Safari extension.

**7TV for Safari does not collect any data.** The developer runs no server and receives nothing from the app or the extension. There are no accounts, analytics, ads, crash reporters, or tracking.

## What the extension reads

The extension runs only on `twitch.tv`. It reads the following from the open Twitch page:

- the channel you are watching
- chat messages, to replace emote names with images
- the Twitch emotes available to you
- whether you are signed in and can use Twitch's GIF picker on that channel

This information stays in the browser tab. The extension keeps it in memory and does not write it to disk.

## What leaves your Mac

The extension downloads emotes from these services:

| Service | Hosts | What the request contains |
| --- | --- | --- |
| 7TV | `7tv.io`, `cdn.7tv.app` | The Twitch channel's numeric ID, an emote set ID, or an emote ID |
| BetterTTV | `api.betterttv.net`, `cdn.betterttv.net` | The Twitch channel's numeric ID, an emote set ID, or an emote ID |
| FrankerFaceZ | `api.frankerfacez.com`, `cdn.frankerfacez.com` | The Twitch channel's numeric ID, an emote set ID, or an emote ID |
| Twitch | `static-cdn.jtvnw.net` | An emote ID |

The channel ID identifies the channel you are watching, not you. The extension does not send your Twitch username, your user ID, or your chat messages to any of these services.

As with any web request, each service can see your IP address and standard browser headers. Its own privacy policy covers how it handles them.

## The Mac app

The Mac app makes no network requests, and its sandbox blocks them. It asks Safari whether the extension is on and shows the answer. Links in the app open in your browser.

## Changes and contact

Changes to this policy appear in this file, and its [history](https://github.com/duaneadam/7tv-Safari/commits/main/PRIVACY.md) is public. Send questions through [GitHub issues](https://github.com/duaneadam/7tv-Safari/issues).

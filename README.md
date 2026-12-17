# 7TV for Safari (Twitch)

An unofficial, lightweight Safari Manifest V3 port of [SevenTV/Extension](https://github.com/SevenTV/Extension), built with [WXT](https://wxt.dev) and [Vue 3](https://vuejs.org), scoped exclusively to Twitch (`*://*.twitch.tv/*`).

> This is an independent community port and is not affiliated with or endorsed by SEVENTV SARL, Twitch Interactive, Inc., FrankerFaceZ, or BetterTTV (NightDev, LLC).

## Features

- **Multi-provider emotes and emojis**: 7TV, FrankerFaceZ (FFZ), BetterTTV (BTTV), Twitch, and category-sharded Twemoji emojis.
- **Built-in Twitch Giphy retained**: Native Giphy GIF cards and report buttons in chat remain untouched, and an eligibility-checked `GIFs` pill in the emote menu opens Twitch's built-in GIF picker (`showEmotePicker("GIFS")`) when the user is logged in and has GIF access on the channel.
- **Emote search**: Debounced search across all five providers that hides empty tabs, auto-switches to the first matching provider, and restores the chosen tab when cleared.
- **Dual hover tooltips**:
  - In the emote picker menu, hovering shows only the emote abbreviation (`Prayge`, `lmao`).
  - In chat, hovering shows a high-resolution preview, abbreviation, alias (`aka`), author, provider logo and label, scope, and zero-width overlays.
- **Safari-safe image loading**: Bidirectional chunk virtualization, fast-scroll velocity gating, static 1x thumbnails at rest in the picker with hover-only animation, and clean image teardown to avoid WebKit memory pressure.

## Scope

Twitch live chat only (`*://*.twitch.tv/*`). Intentionally excluded: onboarding, native emote menu toggle, moderation tools, VOD chat, Kick, YouTube, cosmetics, and live WebSocket updates.

## Build and install on macOS Safari

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build:safari
pnpm build:xcode
```

`pnpm build:xcode` builds `.output/safari-mv3`, validates the manifest with `scripts/verify-manifest.mjs`, and runs `xcrun safari-web-extension-converter` to generate the macOS Safari Xcode project in `safari-xcode/`.

1. Open `safari-xcode/SevenTVSafari/SevenTVSafari.xcodeproj` in Xcode (or build with `xcodebuild`).
2. Sign with your Apple Developer team, or enable **Allow Unsigned Extensions** under **Safari > Develop** (requires **Show features for web developers** in Safari Settings > Advanced).
3. Run `SevenTVSafari.app` once.
4. Enable **7TV for Safari** under **Safari > Settings > Extensions** and grant access to `twitch.tv`.

### Other scripts

```bash
pnpm test:e2e      # Playwright WebKit E2E verification against built extension bundle
pnpm build:emoji   # Rebuild category-sharded emoji SVGs from upstream SevenTV/Extension
```

## Credits and attribution

- **[7TV / SEVENTV SARL & SevenTV/Extension contributors](https://github.com/SevenTV/Extension)** ([contributors](https://github.com/SevenTV/Extension/graphs/contributors), upstream commit `4b82e4d`): Original 7TV browser extension, UI design language, extension icons, provider SVG logos, and upstream emoji sprite sheets.
- **[Twemoji](https://github.com/twitter/twemoji)** (Copyright Twitter, Inc. and contributors; community fork [jdecked/twemoji](https://github.com/jdecked/twemoji)): Emoji SVG artwork bundled in `public/emoji/`, licensed under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **[FrankerFaceZ](https://www.frankerfacez.com)** (Dan Salvato, SirStendec, and FFZ contributors): Public FFZ emote API and logo.
- **[BetterTTV](https://betterttv.com)** (NightDev, LLC): Public BTTV emote API and logo.
- **[Twitch](https://www.twitch.tv)** (Twitch Interactive, Inc.): Native Twitch emotes and built-in Giphy integration.
- **[WXT](https://wxt.dev)** (Aaron Kowalski / aklinker1 and contributors) and **[Vue 3](https://vuejs.org)** (Evan You and contributors): Web Extension and UI frameworks.

## License

This repository incorporates assets and design derived from [SevenTV/Extension](https://github.com/SevenTV/Extension) and is distributed under the **Apache License 2.0 with Commons Clause License Condition v1.0** (no right to Sell the Software). See [LICENSE.md](LICENSE.md), [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md), and [NOTICE](NOTICE) for full license text and third-party notices.

# 7TV for Safari (Twitch)

Safari-only Manifest V3 port of [SevenTV/Extension](https://github.com/SevenTV/Extension) built with [WXT](https://wxt.dev) and Vue 3, scoped strictly to Twitch (`*://*.twitch.tv/*`).

## Included features

- Multi-provider emotes and emojis: 7TV, FrankerFaceZ (FFZ), BetterTTV (BTTV), Twitch (`PLATFORM`), and category-sharded Emoji.
- Built-in Twitch Giphy retained: native Giphy GIF messages and report buttons remain untouched in chat, and a `GIFs` pill in the picker header opens Twitch's built-in GIF section (`showEmotePicker("GIFS")`).
- Integrated emote search filtering across all five providers, hiding empty tabs and auto-switching when the active provider has no matches, then restoring the chosen tab on clear.
- Dual hover tooltips: hovering in the emote menu shows only the emote abbreviation (`Prayge`, `lmao`), while hovering in chat shows the preview, abbreviation, alias (`aka`), author, provider logo and label, scope, and zero-width overlays.

## Scope notes

- Twitch live stream chat only (`*://*.twitch.tv/*`). VOD chat, onboarding, native emote menu toggle, moderation tools, Kick, and YouTube are excluded.

## Commands

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build:safari
pnpm test:e2e
pnpm build:xcode
```

`pnpm build:xcode` builds `.output/safari-mv3`, validates the manifest with `scripts/verify-manifest.mjs`, and runs `xcrun safari-web-extension-converter` to generate the macOS Safari Xcode project in `safari-xcode/`. Open `safari-xcode/SevenTVSafari/SevenTVSafari.xcodeproj` in Xcode, sign with your Apple Developer team (or enable **Allow Unsigned Extensions** under Safari > Develop), run the app once, and enable the extension in Safari Settings under Extensions.

## Attribution and license

Provider APIs, SVG logos, and emoji assets (`public/emoji/`) are derived from [SevenTV/Extension](https://github.com/SevenTV/Extension) (Apache 2.0 with Commons Clause, see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)) and Twemoji.

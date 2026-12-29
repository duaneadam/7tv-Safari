# Release 7TV for Safari on macOS

This guide covers the free Mac App Store release and the optional notarized DMG. Both need a paid Apple Developer Program membership, Xcode, and `brew install xcodegen`.

## Set up signing

1. Copy the example file. Git ignores the copy.

	```bash
	cp macos/Config/Local.xcconfig.example macos/Config/Local.xcconfig
	```

2. Set `DEVELOPMENT_TEAM` to your team ID from [your membership details](https://developer.apple.com/account#MembershipDetailsCard).
3. Sign in to the same team in **Xcode > Settings > Accounts**.

The archive commands let Xcode register the bundle IDs and create certificates and profiles for that team.

## Set the version

Edit `macos/Config/Shared.xcconfig`:

- `MARKETING_VERSION` is the public version. The web extension's manifest uses it too.
- `CURRENT_PROJECT_VERSION` is the build number. Raise it for every upload.

## Create the App Store Connect record

In [App Store Connect](https://appstoreconnect.apple.com/apps), add a macOS app with these values:

| Field | Value |
| --- | --- |
| Bundle ID | `me.duaneadam.7tvSafari` |
| Name | The value of `APP_DISPLAY_NAME`. See [Choose a name](#choose-a-name-that-passes-guideline-521). |
| Category | Utilities |
| Price | Free. The Commons Clause in `LICENSE.md` does not allow you to sell the app. |
| Privacy policy URL | `https://github.com/duaneadam/7tv-Safari/blob/main/PRIVACY.md` |
| App privacy | Data Not Collected |
| Screenshots | 1 to 10 images at 1280 x 800, 1440 x 900, 2560 x 1600, or 2880 x 1800, with no alpha channel |

"Data Not Collected" depends on [`PRIVACY.md`](../PRIVACY.md) staying true. Review [Apple's privacy definitions](https://developer.apple.com/app-store/app-privacy-details/) and confirm the emote providers' data practices before selecting it, and recheck both before adding a host, storage, or analytics.

Take one screenshot of the companion app, one of the emote menu in Twitch chat, and one of an emote tooltip. Use a channel whose owner agreed to appear, because the page shows their video and chat.

If the DSA trader question appears, answer it for your own situation.

## Choose a name that passes Guideline 5.2.1

[Guideline 5.2.1](https://developer.apple.com/app-store/review/guidelines/#intellectual-property) bars third-party trademarks used without permission. "7TV" belongs to SEVENTV SARL, so review may reject the name. Written permission from SEVENTV SARL is the strongest answer. Attach it under **App Review Information**.

If you have no permission and review objects, rebrand:

1. Change `APP_DISPLAY_NAME` in `macos/Config/Shared.xcconfig`. The app, copyright notice, extension, and manifest all use it.
2. Change the name in App Store Connect to match.
3. Replace the files in `public/icon/`. They are the 7TV logo, and Safari shows them beside the extension's name.
4. Replace the 7TV logo on the chat button in `src/content/dom/picker-button.ts`.
5. Replace `macos/Icon/AppIcon.svg` and `macos/Icon/AppIcon-1024.png`, then run `pnpm build:icon`.
6. If you also want the `.app` filename in Finder to change from `SevenTVSafari.app`, update the target and scheme name in `macos/project.yml`, `scripts/archive-macos.sh`, and `scripts/verify-macos-bundle.ts`.

The description may still say which emote services the extension supports.

## Upload a build

### Option 1: GitHub Actions with an App Store Connect API key

You can archive, cloud-sign, and upload to App Store Connect from GitHub Actions without exporting `.p12` certificates.

1. In [Apple Developer Identifiers](https://developer.apple.com/account/resources/identifiers/list), register two macOS App IDs once:
   - `me.duaneadam.7tvSafari`
   - `me.duaneadam.7tvSafari.Extension`
2. In **App Store Connect > Users and Access > Integrations > App Store Connect API**, generate a Team Key with the **Admin** role (or **App Manager** if the App IDs are already registered). Download the `.p8` file once and note the **Key ID** and **Issuer ID**.
3. In your GitHub repository under **Settings > Secrets and variables > Actions**, add four repository secrets:
   - `APPLE_TEAM_ID`: your 10-character Apple Developer Team ID from [Membership Details](https://developer.apple.com/account#MembershipDetailsCard)
   - `ASC_KEY_ID`: the Key ID of the App Store Connect API key
   - `ASC_ISSUER_ID`: the Issuer ID shown at the top of the Integrations page
   - `ASC_KEY_P8`: the full contents of the downloaded `AuthKey_<KeyID>.p8` file (including the `BEGIN PRIVATE KEY` and `END PRIVATE KEY` lines)
4. Open the **Actions** tab in GitHub, select **Release macOS to App Store Connect**, and click **Run workflow**. Leave `build_number` empty to use `github.run_number` automatically.
5. Wait for App Store Connect to finish processing the uploaded build.

### Option 2: local build and Transporter

1. Build, sign, export, and verify the package.

	```bash
	pnpm archive:appstore
	```

2. Upload the exported `.pkg` from `build/macos/appstore/` with [Transporter](https://apps.apple.com/app/transporter/id1450874784).
3. Wait for App Store Connect to finish processing the build.

## Test with TestFlight

1. Add the build to an internal group in the **TestFlight** tab. Internal testers need no review.
2. Install the build from TestFlight on a Mac that has no development copy of the app.
3. Follow the setup steps in the app, then check emotes in a live channel.

External testers need a beta review first.

## Submit for review

Paste these notes into **App Review Information > Notes**, and update the name if you changed it:

```text
7TV for Safari is a free Safari extension that shows community emotes in Twitch chat.
It has no account, purchases, ads, or data collection.

To test:
1. Open the app and click "Open Safari Extension Settings".
2. Turn on "7TV for Safari".
3. Open any live channel on https://www.twitch.tv and allow the extension on twitch.tv.
   You do not need a Twitch account to see emotes in chat.
4. Reload the page. Emote names in chat appear as images. Hover over one to see its details.
5. To see the emote menu, sign in to Twitch and click the new button in the chat box.

The extension runs only on twitch.tv. It downloads public emote lists from 7tv.io,
api.betterttv.net, and api.frankerfacez.com.

This is an independent, unofficial port of an open source project. The app states this on
its main screen, and "Licenses & Attribution" shows the required notices.
Source code: https://github.com/duaneadam/7tv-Safari
```

Select the build, then click **Add for Review**.

## Release a notarized DMG

This path is optional and does not involve App Review.

1. Save notarization credentials once. The command prompts for your Apple ID, team ID, and an [app-specific password](https://support.apple.com/102654).

	```bash
	xcrun notarytool store-credentials 7tv-notary
	```

2. Build, notarize, and staple the DMG.

	```bash
	NOTARY_PROFILE=7tv-notary pnpm archive:direct
	```

3. Publish `build/macos/direct/SevenTVSafari-<version>.dmg`.

To smoke-test the signed DMG locally without submitting to Apple, run `bash scripts/archive-macos.sh --mode direct --skip-notarize`.

If notarization fails, run `xcrun notarytool log <submission-id> --keychain-profile 7tv-notary` to read the reason.

Do not keep the App Store copy and the DMG copy on one Mac. They share a bundle ID, so Safari may load either one.

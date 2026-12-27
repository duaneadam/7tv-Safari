#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
Usage: scripts/archive-macos.sh --mode unsigned|appstore|direct [--skip-notarize]

  unsigned        Ad hoc signed Release .app for CI and local checks. Needs no Apple account.
  appstore        Signed .pkg to upload to App Store Connect.
  direct          Developer ID signed, notarized, and stapled .dmg.
                  Needs NOTARY_PROFILE, a profile saved with 'xcrun notarytool store-credentials'.
  --skip-notarize Skip notarytool submit and stapler in direct mode for local DMG checks.

appstore and direct need macos/Config/Local.xcconfig.
USAGE
  exit 64
}

mode=""
skip_notarize=0
while [[ $# -gt 0 ]]; do
  case $1 in
    --mode)
      [[ $# -ge 2 ]] || usage
      mode=$2
      shift 2
      ;;
    --skip-notarize)
      skip_notarize=1
      shift
      ;;
    *) usage ;;
  esac
done

case $mode in
  unsigned | appstore)
    [[ $skip_notarize -eq 0 ]] || usage
    ;;
  direct)
    if [[ $skip_notarize -eq 0 && -z ${NOTARY_PROFILE:-} ]]; then
      echo "error: set NOTARY_PROFILE to a profile saved with 'xcrun notarytool store-credentials', or pass --skip-notarize." >&2
      exit 1
    fi
    ;;
  *) usage ;;
esac

cd "$(dirname "${BASH_SOURCE[0]}")/.."

run_pkg_script() {
  local script=$1
  shift
  if pnpm --version >/dev/null 2>&1; then
    pnpm "$script" "$@"
  else
    npm run "$script" -- "$@"
  fi
}

bash scripts/build-safari-xcode.sh

name=SevenTVSafari
out=build/macos/$mode
archive=$out/$name.xcarchive
xcode_args=(-project "macos/$name.xcodeproj" -scheme "$name" -configuration Release)

archive_app() {
  xcodebuild archive -quiet "${xcode_args[@]}" \
    -destination 'generic/platform=macOS' \
    -derivedDataPath "$out/DerivedData" \
    -archivePath "$archive" \
    "$@"
  # Safari cannot resolve the extension when multiple copies share its bundle ID.
  rm -rf "$out/DerivedData"
}

export_archive() {
  xcodebuild -exportArchive -quiet -allowProvisioningUpdates \
    -archivePath "$archive" \
    -exportPath "$out" \
    -exportOptionsPlist "$1"
}

require_signing_team() {
  local settings team
  settings=$(xcodebuild -showBuildSettings "${xcode_args[@]}" 2>/dev/null)
  team=$(sed -n 's/^ *DEVELOPMENT_TEAM = //p' <<<"$settings" | head -1)
  if [[ -z $team || $team == XXXXXXXXXX || $team == YOUR_APPLE_TEAM_ID ]] || grep -qE '^ *CODE_SIGN_IDENTITY = -$' <<<"$settings"; then
    echo "error: no signing team. Copy macos/Config/Local.xcconfig.example to macos/Config/Local.xcconfig and set your team ID." >&2
    exit 1
  fi
}

if [[ $mode != unsigned ]]; then
  require_signing_team
fi

rm -rf "$out"
mkdir -p "$out"

case $mode in
  unsigned)
    archive_app DEVELOPMENT_TEAM= CODE_SIGN_IDENTITY=-
    mv "$archive/Products/Applications/$name.app" "$out/$name.app"
    rm -rf "$archive"
    run_pkg_script verify:macos "$out/$name.app"
    echo "Built $out/$name.app"
    ;;

  appstore)
    archive_app -allowProvisioningUpdates
    export_archive macos/ExportOptions-AppStore.plist
    pkg=$(find "$out" -maxdepth 1 -type f -name '*.pkg' -print -quit)
    if [[ -z $pkg ]]; then
      echo "error: no .pkg exported in $out" >&2
      exit 1
    fi
    pkgutil --expand-full "$pkg" "$out/expanded"
    run_pkg_script verify:macos "$(find "$out/expanded" -type d -name "$name.app" -print -quit)"
    rm -rf "$out/expanded"
    echo "Built $pkg. Upload it with Transporter or Xcode's Organizer."
    ;;

  direct)
    archive_app -allowProvisioningUpdates
    export_archive macos/ExportOptions-DeveloperID.plist
    app=$out/$name.app
    run_pkg_script verify:macos "$app"

    version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
    volume_name=$(plutil -extract CFBundleDisplayName raw "$app/Contents/Info.plist")
    identity=$(codesign -dvv "$app" 2>&1 | sed -n 's/^Authority=//p' | head -1)
    dmg=$out/$name-$version.dmg

    mkdir "$out/dmg"
    ditto "$app" "$out/dmg/$name.app"
    ln -s /Applications "$out/dmg/Applications"
    hdiutil create -quiet -volname "$volume_name" -srcfolder "$out/dmg" -format UDZO "$dmg"
    rm -rf "$out/dmg"

    codesign --sign "$identity" --timestamp "$dmg"
    if [[ $skip_notarize -eq 0 ]]; then
      xcrun notarytool submit "$dmg" --keychain-profile "$NOTARY_PROFILE" --wait
      xcrun stapler staple "$dmg"
      xcrun stapler validate "$dmg"
      spctl --assess --type open --context context:primary-signature --verbose "$dmg"
      echo "Built $dmg"
    else
      echo "Built $dmg (skipped notarization)"
    fi
    ;;
esac

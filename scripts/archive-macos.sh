#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
Usage: scripts/archive-macos.sh --mode unsigned|appstore|appstore-upload|direct [--skip-notarize]

  unsigned         Ad hoc signed Release .app for CI and local checks. Needs no Apple account.
  appstore         Signed .pkg to upload to App Store Connect.
  appstore-upload  CI cloud-signed archive and direct upload to App Store Connect.
                   Needs ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID, and APPLE_TEAM_ID (or Local.xcconfig).
  direct           Developer ID signed, notarized, and stapled .dmg.
                   Needs NOTARY_PROFILE, a profile saved with 'xcrun notarytool store-credentials'.
  --skip-notarize  Skip notarytool submit and stapler in direct mode for local DMG checks.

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
  appstore-upload)
    [[ $skip_notarize -eq 0 ]] || usage
    for var in ASC_KEY_PATH ASC_KEY_ID ASC_ISSUER_ID; do
      if [[ -z ${!var:-} ]]; then
        echo "error: set $var for --mode appstore-upload." >&2
        exit 1
      fi
    done
    if [[ ! -f $ASC_KEY_PATH ]]; then
      echo "error: ASC_KEY_PATH does not exist: $ASC_KEY_PATH" >&2
      exit 1
    fi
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

resolve_team_id() {
  if [[ -n ${APPLE_TEAM_ID:-} ]]; then
    printf '%s' "$APPLE_TEAM_ID"
    return
  fi
  local settings
  settings=$(xcodebuild -showBuildSettings "${xcode_args[@]}" 2>/dev/null)
  sed -n 's/^ *DEVELOPMENT_TEAM = //p' <<<"$settings" | head -1
}

require_signing_team() {
  local settings team
  settings=$(xcodebuild -showBuildSettings "${xcode_args[@]}" 2>/dev/null)
  team=$(resolve_team_id)
  if [[ -z $team || $team == XXXXXXXXXX || $team == YOUR_APPLE_TEAM_ID ]]; then
    echo "error: no signing team. Set APPLE_TEAM_ID or configure DEVELOPMENT_TEAM in macos/Config/Local.xcconfig." >&2
    exit 1
  fi
  if [[ $mode != appstore-upload ]] && grep -qE '^ *CODE_SIGN_IDENTITY = -$' <<<"$settings"; then
    echo "error: CODE_SIGN_IDENTITY is still ad hoc (-). Copy macos/Config/Local.xcconfig.example to macos/Config/Local.xcconfig." >&2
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

  appstore-upload)
    team=$(resolve_team_id)
    archive_app CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- PROVISIONING_PROFILE_SPECIFIER= DEVELOPMENT_TEAM="$team"
    run_pkg_script verify:macos "$archive/Products/Applications/$name.app"
    export_plist=$out/ExportOptions-Upload.plist
    cp macos/ExportOptions-AppStore.plist "$export_plist"
    plutil -replace destination -string upload "$export_plist"
    plutil -replace teamID -string "$team" "$export_plist"
    export_log=$out/export.log
    set +e
    xcodebuild -exportArchive -allowProvisioningUpdates \
      -archivePath "$archive" \
      -exportPath "$out/export" \
      -exportOptionsPlist "$export_plist" \
      -authenticationKeyPath "$ASC_KEY_PATH" \
      -authenticationKeyID "$ASC_KEY_ID" \
      -authenticationKeyIssuerID "$ASC_ISSUER_ID" 2>&1 | tee "$export_log"
    export_status=${PIPESTATUS[0]}
    set -e
    if [[ $export_status -ne 0 ]]; then
      dist_logs=$(sed -n 's/.*Created bundle at path "\([^"]*\.xcdistributionlogs\)".*/\1/p' "$export_log" | tail -1)
      if [[ -n $dist_logs && -d $dist_logs ]]; then
        for log_name in IDEDistribution.critical.log IDEDistribution.standard.log; do
          if [[ -f "$dist_logs/$log_name" ]]; then
            echo "=== $log_name ===" >&2
            tail -n 120 "$dist_logs/$log_name" >&2
          fi
        done
      fi
      exit "$export_status"
    fi
    echo "Uploaded $name to App Store Connect."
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

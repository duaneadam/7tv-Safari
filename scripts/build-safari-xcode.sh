#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

run_pkg_script() {
  if pnpm --version >/dev/null 2>&1; then
    pnpm "$@"
  else
    npm run "$@"
  fi
}

if ! command -v xcodegen >/dev/null; then
  echo "error: xcodegen is not installed. Run 'brew install xcodegen'." >&2
  exit 1
fi

run_pkg_script build:safari

if [[ ! -f macos/App/Assets.xcassets/AppIcon.appiconset/Contents.json ]]; then
  run_pkg_script build:icon
fi

xcodegen generate --spec macos/project.yml

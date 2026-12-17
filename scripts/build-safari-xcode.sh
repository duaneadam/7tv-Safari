#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

pnpm build:safari

OUT_DIR="$ROOT_DIR/safari-xcode"
rm -rf "$OUT_DIR"

xcrun safari-web-extension-converter "$ROOT_DIR/.output/safari-mv3" \
  --project-location "$OUT_DIR" \
  --app-name "7TV for Safari" \
  --bundle-identifier "app.7tv.safari" \
  --macos-only \
  --no-open \
  --no-prompt \
  --force

echo "Generated Safari Xcode project at $OUT_DIR"

#!/bin/bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_ROOT="$(cd "$PROJECT_DIR/../.." && pwd)"
VERSION="$(node -p "require('./package.json').version")"
BUILD_APP_PATH="$PROJECT_DIR/release/mac-universal/Quick Tour Proposal.app"
DELIVERY_DIR="$PROJECT_ROOT/交付文件/当前版本"
DMG_PATH="$DELIVERY_DIR/Quick Tour Proposal $VERSION Universal.dmg"
STAGING_DIR="$(mktemp -d /private/tmp/quick-tour-package.XXXXXX)"
APP_PATH="$STAGING_DIR/Quick Tour Proposal.app"

cleanup() {
  rm -rf "$STAGING_DIR"
}
trap cleanup EXIT

cd "$PROJECT_DIR"
npm run build
npx electron-builder --mac dir --universal

# Sign outside Documents/iCloud. File Provider can continuously restore
# FinderInfo attributes inside app bundles stored in synchronized folders.
ditto "$BUILD_APP_PATH" "$APP_PATH"
xattr -cr "$APP_PATH"

# Internal distribution uses a complete ad-hoc signature. This keeps every
# nested Electron binary internally consistent, but it does not replace Apple
# Developer ID signing and notarization.
codesign \
  --force \
  --deep \
  --sign - \
  --options runtime \
  --entitlements "$PROJECT_DIR/build/entitlements.mac.plist" \
  "$APP_PATH"
# Finder may restore com.apple.FinderInfo while the bundle is being signed.
# It is not part of the signature and must be removed before strict validation.
xattr -cr "$APP_PATH"
codesign --verify --deep --strict --verbose=2 "$APP_PATH"

ln -s /Applications "$STAGING_DIR/Applications"

mkdir -p "$DELIVERY_DIR"
hdiutil create \
  -volname "Quick Tour Proposal $VERSION" \
  -srcfolder "$STAGING_DIR" \
  -ov \
  -format UDZO \
  "$DMG_PATH"
hdiutil verify "$DMG_PATH"
shasum -a 256 "$DMG_PATH"

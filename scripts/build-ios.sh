#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# SixYard Admin - iOS .ipa build script (run on macOS with Xcode + CocoaPods)
#
#   Unsigned IPA (no Apple Developer account needed):
#     bash scripts/build-ios.sh
#     -> build/ipa/SixYard-unsigned.ipa
#     Install on an iPhone with Sideloadly / AltStore / TrollStore (re-signs it).
#
#   Signed IPA (needs Apple Developer Program + Xcode signed into that account):
#     DEVELOPMENT_TEAM=ABCDE12345 bash scripts/build-ios.sh
#     -> build/ipa/*.ipa
#     Optional: EXPORT_METHOD=development (default) | ad-hoc | app-store-connect
#
# Requires: macOS, full Xcode (App Store), CocoaPods, Node.js 18+.
# ---------------------------------------------------------------------------
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This script needs macOS + Xcode. On Windows use Codemagic or GitHub Actions (see README.md / IOS app/README.md)." >&2
  exit 1
fi

if ! command -v xcodebuild >/dev/null 2>&1; then
  echo "xcodebuild not found. Install Xcode from the App Store, open it once, then run:" >&2
  echo "  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer" >&2
  exit 1
fi

if ! command -v pod >/dev/null 2>&1; then
  echo "CocoaPods not found. Install it with one of:" >&2
  echo "  sudo gem install cocoapods" >&2
  echo "  brew install cocoapods" >&2
  exit 1
fi

echo "==> 1/5 Installing npm packages"
if [[ -f package-lock.json ]]; then npm ci; else npm install; fi

echo "==> 2/5 Building web app (dist/)"
npm run build

echo "==> 3/5 Syncing Capacitor iOS project (web assets + plugins)"
npx cap sync ios

echo "==> 4/5 Installing CocoaPods"
(cd ios/App && pod install)

BUILD_DIR="$ROOT/build"
rm -rf "$BUILD_DIR/ipa"
mkdir -p "$BUILD_DIR/ipa"

if [[ -n "${DEVELOPMENT_TEAM:-}" ]]; then
  EXPORT_METHOD="${EXPORT_METHOD:-development}"
  ARCHIVE="$BUILD_DIR/SixYard.xcarchive"
  echo "==> 5/5 Signed archive + export (team $DEVELOPMENT_TEAM, method $EXPORT_METHOD)"
  rm -rf "$ARCHIVE"
  xcodebuild \
    -workspace ios/App/App.xcworkspace \
    -scheme App \
    -configuration Release \
    -destination 'generic/platform=iOS' \
    -archivePath "$ARCHIVE" \
    -allowProvisioningUpdates \
    DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" \
    CODE_SIGN_STYLE=Automatic \
    archive

  cat > "$BUILD_DIR/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>${EXPORT_METHOD}</string>
  <key>teamID</key>
  <string>${DEVELOPMENT_TEAM}</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>stripSwiftSymbols</key>
  <true/>
  <key>compileBitcode</key>
  <false/>
</dict>
</plist>
PLIST

  xcodebuild \
    -exportArchive \
    -archivePath "$ARCHIVE" \
    -exportOptionsPlist "$BUILD_DIR/ExportOptions.plist" \
    -exportPath "$BUILD_DIR/ipa" \
    -allowProvisioningUpdates

  IPA="$(ls "$BUILD_DIR/ipa"/*.ipa | head -n 1)"
  echo "Signed IPA: $IPA"
else
  echo "==> 5/5 Unsigned build (DEVELOPMENT_TEAM not set)"
  xcodebuild \
    -workspace ios/App/App.xcworkspace \
    -scheme App \
    -configuration Release \
    -sdk iphoneos \
    -derivedDataPath "$BUILD_DIR/DerivedData" \
    CODE_SIGNING_ALLOWED=NO \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGN_IDENTITY="" \
    build

  APP="$BUILD_DIR/DerivedData/Build/Products/Release-iphoneos/App.app"
  rm -rf "$BUILD_DIR/ipa/Payload"
  mkdir -p "$BUILD_DIR/ipa/Payload"
  cp -R "$APP" "$BUILD_DIR/ipa/Payload/App.app"
  rm -rf "$BUILD_DIR/ipa/Payload/App.app/_CodeSignature" "$BUILD_DIR/ipa/Payload/App.app/embedded.mobileprovision"
  (cd "$BUILD_DIR/ipa" && zip -qry SixYard-unsigned.ipa Payload)
  echo "Unsigned IPA: $BUILD_DIR/ipa/SixYard-unsigned.ipa"
  echo "It is not signed - install it on an iPhone with Sideloadly / AltStore / TrollStore."
fi

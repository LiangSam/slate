#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Slate"
BUILD_DIR="$ROOT_DIR/macos/build"
APP_BUNDLE="$BUILD_DIR/${APP_NAME}.app"
APPEX_BUNDLE="$APP_BUNDLE/Contents/PlugIns/SlateQuickLook.appex"

echo "1/5 Building web canvas..."
cd "$ROOT_DIR"
pnpm build

echo "2/5 Compiling native Swift NSDocument shell..."
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources/web"
mkdir -p "$APPEX_BUNDLE/Contents/MacOS"

swiftc \
  -O \
  -module-name Slate \
  -target arm64-apple-macosx13.0 \
  -framework AppKit \
  -framework WebKit \
  -framework UniformTypeIdentifiers \
  -lz \
  "$ROOT_DIR/macos/Sources/main.swift" \
  -o "$APP_BUNDLE/Contents/MacOS/$APP_NAME"

echo "3/5 Compiling Quick Look Preview Extension (.appex)..."
swiftc \
  -O \
  -parse-as-library \
  -module-name SlateQuickLook \
  -target arm64-apple-macosx13.0 \
  -Xlinker -e -Xlinker _NSExtensionMain \
  -framework Foundation \
  -framework Quartz \
  -framework UniformTypeIdentifiers \
  "$ROOT_DIR/macos/QuickLookExtension/PreviewProvider.swift" \
  -o "$APPEX_BUNDLE/Contents/MacOS/SlateQuickLook"

echo "4/5 Assembling bundle resources..."
cp "$ROOT_DIR/macos/Info.plist" "$APP_BUNDLE/Contents/Info.plist"
cp "$ROOT_DIR/macos/Resources/icon.icns" "$APP_BUNDLE/Contents/Resources/icon.icns"
cp -R "$ROOT_DIR/dist/." "$APP_BUNDLE/Contents/Resources/web/"
cp "$ROOT_DIR/macos/QuickLookExtension/Info.plist" "$APPEX_BUNDLE/Contents/Info.plist"

echo "5/5 Signing extension and app bundle..."
codesign --force --entitlements "$ROOT_DIR/macos/QuickLookExtension/entitlements.plist" --sign - "$APPEX_BUNDLE"
codesign --force --sign - "$APP_BUNDLE"

du -sh "$APP_BUNDLE"
echo "Done: $APP_BUNDLE"

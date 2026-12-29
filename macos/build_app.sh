#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Slate"
BUILD_DIR="$ROOT_DIR/macos/build"
APP_BUNDLE="$BUILD_DIR/${APP_NAME}.app"

echo "1/4 Building web canvas..."
cd "$ROOT_DIR"
pnpm build

echo "2/4 Compiling native Swift NSDocument shell..."
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources/web"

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

echo "3/4 Assembling bundle resources..."
cp "$ROOT_DIR/macos/Info.plist" "$APP_BUNDLE/Contents/Info.plist"
cp "$ROOT_DIR/macos/Resources/icon.icns" "$APP_BUNDLE/Contents/Resources/icon.icns"
cp -R "$ROOT_DIR/dist/." "$APP_BUNDLE/Contents/Resources/web/"

echo "4/4 Ad-hoc signing $APP_BUNDLE..."
codesign --force --deep --sign - "$APP_BUNDLE"

du -sh "$APP_BUNDLE"
echo "Done: $APP_BUNDLE"

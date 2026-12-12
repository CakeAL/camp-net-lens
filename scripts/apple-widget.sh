#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:-macos}" in
  macos) sdk=macosx; target=apple-darwin; platform=macosx14.0; min=LSMinimumSystemVersion; version=14.0 ;;
  ios) sdk=iphoneos; target=apple-ios; platform=ios17.0; min=MinimumOSVersion; version=17.0 ;;
  ios-simulator) sdk=iphonesimulator; target=apple-ios-sim; platform=ios17.0-simulator; min=MinimumOSVersion; version=17.0 ;;
  *) echo "Usage: $0 macos|ios|ios-simulator" >&2; exit 1 ;;
esac
if [ "$sdk" = macosx ]; then export MACOSX_DEPLOYMENT_TARGET=14.0; else export IPHONEOS_DEPLOYMENT_TARGET=17.0; fi
arch=${2:-$(uname -m)}
rust_arch=$arch
if [ "$arch" = arm64 ]; then rust_arch=aarch64; fi
if [ "$arch" = x86_64 ] && [ "$sdk" = iphonesimulator ]; then target=apple-ios; fi
triple=$rust_arch-$target
export SDKROOT=$(xcrun --sdk "$sdk" --show-sdk-path)
profile=${WIDGET_PROFILE:-release}
out=.nsh/widgets/${1:-macos}/CampNetQuota.appex
bin=$out
if [ "$sdk" = macosx ]; then out=$out/Contents; bin=$out/MacOS; fi
mkdir -p "$bin"
if [ "$profile" = debug ] && [ "$triple" = "$(rustc -vV | sed -n 's/^host: //p')" ]; then
  cargo rustc -p camp-net-widget --crate-type staticlib
  lib=${CARGO_TARGET_DIR:-target}/debug
else
  cargo_profile=$profile
  if [ "$profile" = debug ]; then cargo_profile=dev; fi
  cargo rustc -p camp-net-widget --target "$triple" --profile "$cargo_profile" --crate-type staticlib
  lib=${CARGO_TARGET_DIR:-target}/$triple/$profile
fi
xcrun --sdk "$sdk" swiftc -parse-as-library -O -application-extension -sdk "$SDKROOT" \
  -target "$arch-apple-$platform" -import-objc-header widgets/apple/Quota.h widgets/apple/Quota.swift \
  "$lib/libcamp_net_widget.a" -framework Security -framework SystemConfiguration -framework CoreFoundation \
  -lz -lc++ -Xlinker -dead_strip -o "$bin/CampNetQuota"
cat > "$out/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.cakeal.campnetlens.quota</string>
<key>CFBundleExecutable</key><string>CampNetQuota</string>
<key>CFBundleName</key><string>CampNetQuota</string>
<key>CFBundleDisplayName</key><string>校园网剩余流量</string>
<key>CFBundlePackageType</key><string>XPC!</string>
<key>CFBundleShortVersionString</key><string>$(plutil -extract version raw nsh.json)</string>
<key>CFBundleVersion</key><string>$(plutil -extract build raw nsh.json)</string>
<key>$min</key><string>$version</string>
<key>NSExtension</key><dict>
<key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string>
</dict>
</dict></plist>
PLIST
plutil -lint "$out/Info.plist"

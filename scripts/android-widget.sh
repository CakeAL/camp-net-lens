#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}
android=${ANDROID_JAR:-$(find "$sdk/platforms" -name android.jar | sort -V | tail -1)}
aapt=${AAPT2:-$(find "$sdk/build-tools" -name aapt2 | sort -V | tail -1)}
out=.nsh/widgets
mkdir -p "$out"
work=$(mktemp -d "$out/android.XXXXXX")
trap 'rm -rf "$work"' EXIT
javac --release 8 -Xlint:-options -Werror -encoding UTF-8 -classpath "$android" -d "$work/classes" widgets/android/QuotaWidget.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$aapt" compile --dir widgets/android/res -o "$work/res.zip"
"$aapt" link -I "$android" --manifest widgets/android/AndroidManifest.xml --output-text-symbols "$work/R.txt" \
    -o "$work/validated.apk" "$work/res.zip"
jar cf "$out/camp-quota.aar" -C "$work" classes.jar -C "$work" R.txt \
    -C widgets/android AndroidManifest.xml -C widgets/android res

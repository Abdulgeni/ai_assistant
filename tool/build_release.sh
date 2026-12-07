#!/usr/bin/env bash
# Builds the APK you publish. It refuses to run without the release key, so a
# debug-signed APK cannot be published by accident.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [ ! -f android/key.properties ] || [ ! -f android/app/release.jks ]; then
  echo "No release key yet. Run first:  bash tool/make_release_key.sh" >&2
  exit 1
fi
flutter build apk --release
APK="build/app/outputs/flutter-apk/app-release.apk"
[ -f "$APK" ] || { echo "Build did not produce $APK" >&2; exit 1; }
ls -l "$APK"
sha256sum "$APK"
echo "Publish this file, and the SHA-256 above, in the GitHub release."

#!/usr/bin/env bash
# After `bash tool/build_release.sh`: prepares the files for a GitHub release.
# Refuses if the APK is older than the latest commit (it would not match the tag).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
APK="build/app/outputs/flutter-apk/app-release.apk"
[ -f "$APK" ] || { echo "No APK. Run: bash tool/build_release.sh" >&2; exit 1; }
VER="$(sed -n 's/^version:[[:space:]]*\([0-9][0-9.]*\).*/\1/p' pubspec.yaml | head -1)"
[ -n "$VER" ] || { echo "Could not read the version from pubspec.yaml" >&2; exit 1; }
if [ -n "$(git status --porcelain)" ]; then echo "Uncommitted changes: commit first, so the APK matches a commit." >&2; exit 1; fi
if [ "$(stat -c %Y "$APK")" -lt "$(git log -1 --format=%ct)" ]; then
  echo "The APK is older than the latest commit. Rebuild it: bash tool/build_release.sh" >&2; exit 1
fi
OUT="build/release"; mkdir -p "$OUT"
NAME="rafiq-$VER.apk"
cp "$APK" "$OUT/$NAME"
SHA="$(sha256sum "$OUT/$NAME" | cut -d' ' -f1)"
COMMIT="$(git log -1 --format=%h)"
SLUG="$(git remote get-url origin 2>/dev/null | sed -E 's#^(git@github.com:|https://github.com/)##; s#\.git$##' || true)"
case "$SLUG" in */*) GUIDE="https://github.com/$SLUG/blob/main/docs/GATEWAY.md" ;; *) GUIDE="docs/GATEWAY.md in the repository" ;; esac
cat > "$OUT/notes.md" <<NOTES
# Rafiq $VER

First public release of **Rafiq** (رفيق), an Arabic-first AI chat app for Android.

## Before you install

Rafiq does not include any AI by itself. You need to run your own gateway with your own Gemini API key:
see the [gateway guide]($GUIDE). Release builds accept \`https\` gateway addresses only.

## Install

1. Download \`$NAME\` below.
2. Check its SHA-256 (next section).
3. Open the file on your Android phone and allow the install if it asks.
4. On the sign-in screen tap the server icon, enter your gateway address, save, then create an account.

## Verify the download

SHA-256: \`$SHA\`

Windows PowerShell: \`Get-FileHash $NAME -Algorithm SHA256\`  ·  macOS/Linux: \`sha256sum $NAME\`

## Known limitations

- Android only.
- Needs a gateway you run yourself, reachable over https.
- The Arabic text is awaiting a native-speaker review.

Built from commit \`$COMMIT\`.
NOTES
echo "APK:    $OUT/$NAME"
echo "SHA256: $SHA"
echo "Notes:  $OUT/notes.md"
echo
echo "Then:"
echo "  git tag -a v$VER -m \"Rafiq $VER\" && git push origin v$VER"
echo "  gh release create v$VER $OUT/$NAME --title \"Rafiq $VER\" --notes-file $OUT/notes.md"

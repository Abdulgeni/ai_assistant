#!/usr/bin/env bash
# Creates the key that signs the app you publish, and android/key.properties
# (which tells the build where it is). Run once:  bash tool/make_release_key.sh
# Both files are ignored by git. NEVER lose or share them: without this exact
# key nobody can update the app, and anyone holding it can publish as you.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
KS="android/app/release.jks"
PROPS="android/key.properties"
[ -f pubspec.yaml ] || { echo "Run from the project." >&2; exit 1; }
if [ -e "$KS" ] || [ -e "$PROPS" ]; then
  echo "A release key already exists ($KS or $PROPS). Not touching it: replacing it would stop you updating the app." >&2
  exit 1
fi

KEYTOOL=""
if command -v keytool >/dev/null 2>&1; then KEYTOOL="keytool"
elif [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/keytool" ]; then KEYTOOL="$JAVA_HOME/bin/keytool"
else
  for p in "/c/Program Files/Android/Android Studio/jbr/bin/keytool.exe" \
           "$LOCALAPPDATA/Programs/Android Studio/jbr/bin/keytool.exe" \
           "/c/Program Files/Android/Android Studio/jre/bin/keytool.exe"; do
    [ -x "$p" ] && { KEYTOOL="$p"; break; }
  done
fi
[ -n "$KEYTOOL" ] || { echo "keytool not found. It comes with Java / Android Studio (look for jbr/bin/keytool.exe) - tell me where Android Studio is installed." >&2; exit 1; }

read -r -p "Name for the certificate (letters, digits, spaces; e.g. your name): " NAME
[[ "$NAME" =~ ^[A-Za-z0-9\ ]{2,60}$ ]] || { echo "Use 2-60 letters, digits or spaces." >&2; exit 1; }
read -r -s -p "Choose a key password (8+ characters, no backslash): " P1; echo
read -r -s -p "Repeat it: " P2; echo
[ "$P1" = "$P2" ] || { echo "Passwords differ." >&2; exit 1; }
[ "${#P1}" -ge 8 ] || { echo "Too short." >&2; exit 1; }
case "$P1" in *\\*) echo "No backslash please." >&2; exit 1;; esac

export KS_PASS="$P1"
"$KEYTOOL" -genkeypair -keystore "$KS" -storetype PKCS12 -alias release \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=$NAME" \
  -storepass:env KS_PASS -keypass:env KS_PASS
umask 077
printf 'storePassword=%s\nkeyPassword=%s\nkeyAlias=release\nstoreFile=release.jks\n' "$P1" "$P1" > "$PROPS"
unset KS_PASS P1 P2

echo
echo "Created $KS and $PROPS (both ignored by git)."
echo "NOW: copy BOTH files somewhere safe outside this folder, and keep the password in a password manager."

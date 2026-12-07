# Releasing the Android app

1. Once: `bash tool/make_release_key.sh` — creates the signing key
   (`android/app/release.jks`, `android/key.properties`). Back both up outside
   the repo. They are git-ignored on purpose.
2. Bump `version:` in `pubspec.yaml` (the number after `+` must increase every
   release).
3. `bash tool/build_release.sh` — builds `build/app/outputs/flutter-apk/app-release.apk`
   and prints its SHA-256.
4. Attach the APK and the SHA-256 to a GitHub release.

The app holds no model key. People point it at a gateway they run themselves
(see `gateway/PRODUCTION.md`) via the server icon on the sign-in screen.
Release builds only accept `https` gateway addresses.

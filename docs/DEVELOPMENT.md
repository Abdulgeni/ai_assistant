# Development

## App

```bash
flutter pub get
flutter gen-l10n          # after changing lib/core/localization/arb/*.arb
flutter analyze
flutter test
```

Run on a phone connected over USB with a gateway on your computer:

```bash
adb reverse tcp:8080 tcp:8080
flutter run
```

Then, on the sign-in screen, tap the server icon and enter `http://127.0.0.1:8080`
(plain `http` is accepted in debug builds only).

The same address can be baked in at build time with
`--dart-define=GATEWAY_BASE_URL=...`; an address chosen in the app wins over it.

## Gateway

```bash
cd gateway
npm ci
npm test
```

See [GATEWAY.md](GATEWAY.md) for configuration and [`gateway/PRODUCTION.md`](../gateway/PRODUCTION.md)
for production notes.

## Sign-in (Firebase)

Create a Firebase project, enable **Email/Password**, add an Android app with your application ID
(`android/app/build.gradle.kts`), and put the downloaded `google-services.json` in `android/app/`.
The gateway's `AUTH_ISSUER` and `AUTH_AUDIENCE` must use that project's ID.

## Releasing

See [../RELEASE.md](../RELEASE.md): `bash tool/make_release_key.sh` once, then `bash tool/build_release.sh`.

## Conventions

- Arabic and English strings live in `lib/core/localization/arb/`; Arabic strings should be reviewed by a native speaker.
- Layout uses logical (start/end) directions only, so right-to-left works everywhere.
- Message content is never logged. Keep it that way.

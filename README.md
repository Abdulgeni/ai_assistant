<p align="center">
  <img src="docs/assets/hero.svg" alt="Rafiq — your Arabic-first AI companion" width="100%">
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white">
  <img alt="Flutter" src="https://img.shields.io/badge/Flutter-02569B?logo=flutter&logoColor=white">
  <img alt="Node" src="https://img.shields.io/badge/gateway-Node%2022-5FA04E?logo=nodedotjs&logoColor=white">
  <img alt="Gemini" src="https://img.shields.io/badge/model-Gemini-8E75B2?logo=googlegemini&logoColor=white">
  <img alt="Firebase Auth" src="https://img.shields.io/badge/auth-Firebase-FFCA28?logo=firebase&logoColor=black">
  <img alt="Languages" src="https://img.shields.io/badge/UI-العربية%20·%20English-1B3EA4">
</p>

<p align="center">
  <b>Rafiq</b> (<span dir="rtl">رفيق</span>, "companion") is an AI chat app that starts from Arabic —
  true right-to-left layout, answers that stream in as they are written, and a design that
  keeps your keys and your conversations in your own hands.
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="docs/GATEWAY.md">Run your gateway</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-privacy--security">Privacy</a> ·
  <a href="#-build-from-source">Build from source</a> ·
  <a href="#-بالعربية">بالعربية</a>
</p>

---

## ✨ Highlights

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🌍 Arabic-first</h3>
      Full RTL layout using logical directions, an Arabic and English interface you can switch with one tap,
      and light and dark themes. Your language and theme are remembered.
    </td>
    <td width="33%" valign="top">
      <h3>⚡ Streaming answers</h3>
      Replies appear word by word over server-sent events, with a keep-alive heartbeat so long answers
      survive flaky mobile networks.
    </td>
    <td width="33%" valign="top">
      <h3>🔑 No keys in the app</h3>
      The app never holds a model-provider key. It talks only to a gateway that you run, and the key
      lives there.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🔐 Real sign-in</h3>
      Email and password through Firebase Authentication, with password reset. The gateway verifies every
      request's token against Google's public keys.
    </td>
    <td valign="top">
      <h3>🗂️ Private by account</h3>
      Chats are stored on your phone, in a separate database for each signed-in account.
      Signing out and in as someone else shows none of the previous account's data.
    </td>
    <td valign="top">
      <h3>🧭 Your server, your choice</h3>
      Point the app at any gateway from the sign-in screen — no rebuild. Release builds accept
      <code>https</code> only.
    </td>
  </tr>
</table>

## 🎬 See it in action

<p align="center">
  <img src="docs/assets/chat-demo.svg" alt="Animated illustration of an Arabic conversation in Rafiq" width="360">
  <br>
  <sub>Illustration of the experience — not a screenshot.</sub>
</p>

## 🧩 How it works

Rafiq is two small pieces: the **Android app** and a **gateway** you run. The gateway is the only thing
that ever sees your model key.

```mermaid
flowchart LR
  A["📱 Rafiq app<br/>Flutter · Riverpod · Drift"] -- "HTTPS + SSE<br/>Bearer ID token" --> G["🛡️ Your gateway<br/>Node 22 · Fastify"]
  A -- "email + password" --> F["🔐 Firebase Auth"]
  G -- "verifies the token<br/>(JWKS, RS256)" --> F
  G -- "streams the answer" --> M["✨ Gemini API"]
  K["🔑 Model key<br/>stored only here"] -.-> G
```

| Piece | What it does |
| --- | --- |
| **App** (`lib/`) | Chat UI, Arabic/English, local history in SQLite (Drift), Firebase sign-in. |
| **Gateway** (`gateway/`) | Checks the sign-in token, rate-limits, adds the model key, streams the reply back. |
| **Model** | Google Gemini today. The gateway has a provider interface, so others can be added. |

## 🚀 Quick start

> **Important:** the app does not include any AI by itself. To get answers you need a gateway running
> with your own Gemini API key. It takes a few minutes — see the [gateway guide](docs/GATEWAY.md).

1. **Install the app.** Download the latest `app-release.apk` from the [Releases page](../../releases),
   check its SHA-256 against the one in the release notes, and install it on your Android phone
   (you may need to allow installs from your browser or file manager).
2. **Run a gateway.** Follow [docs/GATEWAY.md](docs/GATEWAY.md). You will need a free
   [Gemini API key](https://aistudio.google.com/apikey) and a server that is reachable over **https**.
3. **Tell the app where it is.** On the sign-in screen tap the server icon, enter your gateway address
   (for example `https://gateway.example.com`), and save. Then sign in or create an account.

## 🛡️ Privacy & security

- **No model key on the phone.** Nothing in the APK can be extracted to use your model account.
- **Your sign-in token goes to the gateway you choose.** Only point the app at a gateway you trust:
  its operator can see the token while it is valid, and the questions you ask.
- **Questions are forwarded to Google's Gemini API** by the gateway, under Google's terms for that API.
- **The gateway never logs message content**, and clients cannot inject system prompts.
- **https only in release builds.** Keys and auth settings are configuration on the gateway, never code.
- **Local history stays on your phone**, one database per account.

## 🔧 Build from source

You need the [Flutter SDK](https://docs.flutter.dev/get-started/install), Android tooling and, for the
gateway, Node 22. Sign-in uses Firebase, so create your own Firebase project, enable **Email/Password**,
register an Android app with your own application ID, and put its `google-services.json` in `android/app/`.
Details, tests and the release-signing flow are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and
[RELEASE.md](RELEASE.md).

```bash
flutter pub get
flutter gen-l10n
flutter analyze && flutter test
flutter run
```

## 🗺️ Project layout

```text
lib/
  core/          theme, localization, networking (SSE), config
  data/          Drift database, repositories, Firebase auth adapter, settings
  domain/        entities and interfaces (auth, settings, voice engine)
  presentation/  screens, widgets, Riverpod providers
gateway/         Node 22 + Fastify gateway, Dockerfile, deploy script
docs/            guides and assets
tool/            release-signing and build scripts
```

## 🧭 Roadmap

- Voice conversations (half-duplex: listen, then speak)
- Answers with sources, backed by retrieval on the gateway
- Firebase hardening: email verification and App Check
- A settings screen, including the server address after sign-in

## 📄 License

Released under the [MIT License](LICENSE). Fonts and packages used by the app keep their own licenses.

## 🌙 بالعربية

<div dir="rtl">

<p><b>رفيق</b> تطبيق محادثة بالذكاء الاصطناعي يبدأ من العربية: واجهة تدعم الاتجاه من اليمين إلى اليسار بالكامل،
وإجابات تصل تدريجيًا أثناء كتابتها، وسجل محادثات محفوظ على هاتفك ومنفصل لكل حساب.</p>

<p><b>ملاحظة مهمة:</b> التطبيق لا يحتوي على أي مفتاح للنموذج، ولا يعمل بالذكاء الاصطناعي وحده.
لتحصل على إجابات عليك تشغيل «بوابة» (gateway) خاصة بك بمفتاح Gemini الخاص بك.</p>

<ol>
  <li>نزّل ملف APK من <a href="../../releases">صفحة الإصدارات</a> وثبّته على هاتف أندرويد.</li>
  <li>شغّل البوابة باتباع <a href="docs/GATEWAY.md">دليل البوابة</a>. يجب أن تكون متاحة عبر <code>https</code>.</li>
  <li>في شاشة تسجيل الدخول اضغط أيقونة الخادم، وأدخل عنوان بوابتك، ثم احفظ وسجّل دخولك.</li>
</ol>

<p>عنوان البوابة الذي تدخله يستقبل رمز تسجيل دخولك وأسئلتك، فاستخدم بوابة تثق بها فقط.</p>

</div>

---

<p align="center">
  <sub>Made with care by <a href="https://github.com/Abdulgeni">Abdulgeni</a> · رفيق · Rafiq</sub>
</p>

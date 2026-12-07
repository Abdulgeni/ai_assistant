# Running your own Rafiq gateway

The Rafiq app never holds an AI key. It talks to a small server — the **gateway** — that you run.
The gateway checks who is asking, keeps your Gemini key, streams the answer back, and never logs
what was said.

```mermaid
flowchart LR
  A["📱 App"] -- "https + SSE" --> P["🔒 https front<br/>(Caddy / tunnel / host)"]
  P --> G["🛡️ Gateway :8080"]
  G --> M["✨ Gemini API"]
```

**You need:** a Gemini API key, a machine that stays on (a VPS, a home server, a small cloud service), and
a way to expose it over **https** — release builds of the app refuse plain `http`.

---

## 1. Get a Gemini API key

Create one in [Google AI Studio](https://aistudio.google.com/apikey). Treat it like a password: it goes
into the gateway's environment, never into the app or the repository.

## 2. Create the configuration

Save this as `gateway.env` (outside the repository, or make sure it is git-ignored):

```ini
NODE_ENV=production
PROVIDER=gemini
GEMINI_API_KEY=paste-your-key-here
GEMINI_MODEL=gemini-3.5-flash-lite

AUTH_MODE=jwks
AUTH_JWKS_URI=https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com
AUTH_ALGORITHMS=RS256
AUTH_ISSUER=https://securetoken.google.com/<FIREBASE_PROJECT_ID>
AUTH_AUDIENCE=<FIREBASE_PROJECT_ID>
```

| Setting | Meaning |
| --- | --- |
| `NODE_ENV=production` | Turns on the strict checks. In production the gateway refuses development-only settings (the mock provider and shared-secret `hs256` auth). |
| `PROVIDER` | `gemini` for real answers. `mock` is for development only. |
| `GEMINI_API_KEY` | Your key from step 1. |
| `GEMINI_MODEL` | The model name to call. Use one your key can access. |
| `AUTH_*` | How the gateway verifies the app's sign-in token. See below for the project ID. |

More settings (limits, grounding, timeouts) are listed in [`gateway/.env.example`](../gateway/.env.example)
and [`gateway/PRODUCTION.md`](../gateway/PRODUCTION.md).

### Which `<FIREBASE_PROJECT_ID>`?

The gateway must trust the Firebase project that the **app** signs in with.

- **Using the released APK:** use the project ID that APK was built with: `ai-assistant-a0794`.
- **Using an APK you built yourself:** use the ID of *your* Firebase project (Firebase console →
  Project settings → Project ID).

## 3. Start it

### With Docker (recommended)

```bash
docker build -t rafiq-gateway ./gateway
docker run -d --name rafiq-gateway --restart unless-stopped \
  -p 8080:8080 --env-file gateway.env rafiq-gateway
```

### Or with Node 22

```bash
cd gateway
npm ci --omit=dev
node --env-file=../gateway.env src/index.js
```

### Check that it is alive

```bash
curl http://localhost:8080/healthz
# {"status":"ok"}

curl -i -X POST http://localhost:8080/v1/chat/stream \
  -H 'content-type: application/json' -d '{}'
# HTTP/1.1 401 ...   (no sign-in token, so it must be refused)
```

To test your Gemini key and model on their own, from the `gateway` folder run
`npm run gemini-check -- "hello"`.

## 4. Put https in front

The gateway speaks plain HTTP on port 8080. Put a front in place that adds https and does **not buffer**
the response (answers are streamed).

**Caddy** — gets and renews a certificate automatically:

```caddyfile
gateway.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

**nginx** — turn buffering off for the stream:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 360s;
}
```

**A tunnel** (no open ports at home), for example Cloudflare Tunnel:

```bash
cloudflared tunnel --url http://localhost:8080
```

**A managed host.** The repository includes [`gateway/deploy/cloud_run.sh`](../gateway/deploy/cloud_run.sh),
which deploys to Google Cloud Run. Cloud Run needs a billing account, and Google may ask for a payment
or deposit when you add one in some countries.

These are standard setups, offered as starting points.

## 5. Point the app at it

On the app's sign-in screen tap the **server icon**, enter the address with no path
(for example `https://gateway.example.com`), and save. Then sign in and send a message.

---

## Limits to know about

- **Rate limiting is per instance** and kept in memory. If you run several copies behind a balancer, each
  one limits on its own.
- **A single answer can stream for up to 5 minutes.**
- **No compression** is applied to the stream, so words arrive immediately.
- A gateway operator can see the sign-in token (while valid) and the questions asked. Only share your
  gateway with people you trust, and only use a gateway you trust.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| "Cannot reach the server" in the app | Wrong address, wrong scheme (`https` against a plain-HTTP gateway, or the reverse), wrong port, gateway not running, or a firewall. Check the address with `curl` from another device. |
| Works in a debug build, not in the release APK | Release builds only accept `https`. Add an https front (step 4). |
| `401` for signed-in users | `AUTH_ISSUER` / `AUTH_AUDIENCE` do not match the Firebase project the app uses, or the gateway's clock is far off. |
| Whole answer appears at once | Something in front is buffering. Turn buffering off (see nginx above). |
| `429` | The rate limit was hit. Wait a moment, or raise the limits in the configuration. |
| Errors from the model | Check `GEMINI_API_KEY` and `GEMINI_MODEL` with `npm run gemini-check`. |
| The gateway exits at start-up | It prints which settings are invalid. In production it refuses the mock provider and `hs256` auth. |

# Running the gateway in production

Required environment (the gateway refuses to start if any is wrong):

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` (the image sets it) |
| `PROVIDER` | `gemini` (`mock` is refused in production) |
| `GEMINI_API_KEY` | your Gemini key. Keep it in the host's secret store, never in the image or in git |
| `GEMINI_MODEL` | e.g. `gemini-3.5-flash-lite` |
| `AUTH_MODE` | `jwks` (`hs256` is refused in production) |
| `AUTH_JWKS_URI` | `https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com` |
| `AUTH_ISSUER` | `https://securetoken.google.com/<firebase-project-id>` |
| `AUTH_AUDIENCE` | `<firebase-project-id>` |
| `AUTH_ALGORITHMS` | `RS256` |

The image listens on `0.0.0.0:8080` (override with `HOST` / `PORT`) and answers
`GET /healthz`. Terminate TLS in front of it (the hosting platform does this);
the app requires https in release builds.

Known limits to plan for:
- The rate limiter is per instance, in memory. With several instances each
  one keeps its own counts, so the real limit is roughly instances x limit.
- Streams can run up to 5 minutes (`maxDurationMs`). Make sure the platform's
  request timeout is at least that long.
- No response compression is used on purpose (it would buffer the stream).

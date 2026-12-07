#!/usr/bin/env bash
# Deploys the gateway to Google Cloud Run. Run it in Cloud Shell, from the
# unzipped gateway folder:   bash deploy/cloud_run.sh
# Safe to run again: it updates the secret and the service in place.
set -euo pipefail

SERVICE="${SERVICE:-ai-assistant-gateway}"
REGION="${REGION:-europe-west1}"
FIREBASE_PROJECT_ID="${FIREBASE_PROJECT_ID:-ai-assistant-a0794}"
GEMINI_MODEL="${GEMINI_MODEL:-gemini-3.5-flash-lite}"
SECRET="${SECRET:-gemini-api-key}"
MAX_INSTANCES="${MAX_INSTANCES:-2}"

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$SRC/Dockerfile" ] && [ -f "$SRC/src/index.js" ] || { echo "Dockerfile or src/ not found in $SRC" >&2; exit 1; }

PROJECT_ID="$(gcloud config get-value project 2>/dev/null || true)"
[ -n "$PROJECT_ID" ] || { echo "No project selected. Run: gcloud config set project YOUR_PROJECT_ID" >&2; exit 1; }
echo "Project: $PROJECT_ID   Region: $REGION   Service: $SERVICE"

echo "== Enabling the services this needs (first run takes a minute)"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com

echo "== Gemini key (typed here, hidden, never printed or saved to a file)"
if gcloud secrets describe "$SECRET" >/dev/null 2>&1; then
  read -r -p "Secret '$SECRET' exists. Replace its value with a new key? [y/N] " ANSWER
  REPLACE=0; [ "$ANSWER" = "y" ] && REPLACE=1
else
  REPLACE=2
fi
if [ "$REPLACE" != "0" ]; then
  read -r -s -p "Paste your Gemini API key and press Enter: " GEMINI_KEY; echo
  [ "${#GEMINI_KEY}" -ge 16 ] || { echo "That does not look like a key (too short)." >&2; exit 1; }
  if [ "$REPLACE" = "2" ]; then
    printf '%s' "$GEMINI_KEY" | gcloud secrets create "$SECRET" --data-file=- --replication-policy=automatic >/dev/null
  else
    printf '%s' "$GEMINI_KEY" | gcloud secrets versions add "$SECRET" --data-file=- >/dev/null
  fi
  unset GEMINI_KEY
fi
VERSION="$(gcloud secrets versions list "$SECRET" --filter='state=ENABLED' --sort-by=~createTime --limit=1 --format='value(name.basename())')"
[ -n "$VERSION" ] || { echo "Could not find an enabled version of the secret." >&2; exit 1; }

echo "== Letting the service read the secret"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
gcloud secrets add-iam-policy-binding "$SECRET" \
  --member="serviceAccount:${RUNTIME_SA}" --role="roles/secretmanager.secretAccessor" >/dev/null

echo "== Building and deploying (a few minutes)"
gcloud run deploy "$SERVICE" \
  --source "$SRC" \
  --region "$REGION" \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances "$MAX_INSTANCES" \
  --timeout 360 \
  --cpu 1 --memory 512Mi \
  --set-env-vars "NODE_ENV=production,PROVIDER=gemini,GEMINI_MODEL=${GEMINI_MODEL},AUTH_MODE=jwks,AUTH_JWKS_URI=https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com,AUTH_ISSUER=https://securetoken.google.com/${FIREBASE_PROJECT_ID},AUTH_AUDIENCE=${FIREBASE_PROJECT_ID},AUTH_ALGORITHMS=RS256" \
  --set-secrets "GEMINI_API_KEY=${SECRET}:${VERSION}" \
  --quiet

URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"
echo
echo "Deployed: $URL"
echo "Use this in the app:  GATEWAY_BASE_URL=$URL"

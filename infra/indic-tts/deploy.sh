#!/usr/bin/env bash
set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID}"
: "${HF_TOKEN:?Set HF_TOKEN after accepting the ai4bharat/indic-parler-tts Hugging Face model conditions}"
REGION="${GCP_REGION:-asia-south1}"
RENDERER_SERVICE="${RENDERER_SERVICE:-klassyfic-video-renderer}"
TTS_SERVICE="${TTS_SERVICE:-klassyfic-indic-tts}"
HF_SECRET="${HF_SECRET:-klassyfic-indic-tts-hf-token}"
API_SECRET="${API_SECRET:-klassyfic-indic-tts-api-key}"
IMAGE="gcr.io/${GCP_PROJECT_ID}/${TTS_SERVICE}:indic-parler-tts"
TTS_SOURCE_COMMIT="a275770a391a87bb6d3a130b0e4b283b5fa42e11"

gcloud config set project "$GCP_PROJECT_ID" >/dev/null

ensure_secret() {
  local name="$1"
  if ! gcloud secrets describe "$name" --project "$GCP_PROJECT_ID" >/dev/null 2>&1; then
    gcloud secrets create "$name" --replication-policy=automatic --project "$GCP_PROJECT_ID" >/dev/null
  fi
}

ensure_secret "$HF_SECRET"
printf '%s' "$HF_TOKEN" | gcloud secrets versions add "$HF_SECRET" --data-file=- --project "$GCP_PROJECT_ID" >/dev/null

ensure_secret "$API_SECRET"
if ! gcloud secrets versions list "$API_SECRET" --project "$GCP_PROJECT_ID" --limit=1 --format='value(name)' | grep -q .; then
  openssl rand -hex 32 | gcloud secrets versions add "$API_SECRET" --data-file=- --project "$GCP_PROJECT_ID" >/dev/null
fi

PROJECT_NUMBER="$(gcloud projects describe "$GCP_PROJECT_ID" --format='value(projectNumber)')"
BUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"
RENDERER_SA="$(gcloud run services describe "$RENDERER_SERVICE" --region "$REGION" --project "$GCP_PROJECT_ID" --format='value(spec.template.spec.serviceAccountName)' 2>/dev/null || true)"
if [[ -z "$RENDERER_SA" ]]; then
  RENDERER_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
fi

gcloud secrets add-iam-policy-binding "$HF_SECRET" --member="serviceAccount:$BUILD_SA" --role="roles/secretmanager.secretAccessor" --project "$GCP_PROJECT_ID" >/dev/null
gcloud secrets add-iam-policy-binding "$API_SECRET" --member="serviceAccount:$RENDERER_SA" --role="roles/secretmanager.secretAccessor" --project "$GCP_PROJECT_ID" >/dev/null

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
git clone --quiet https://github.com/vexyl-ai/vexyl-tts.git "$TMP_DIR/vexyl-tts"
git -C "$TMP_DIR/vexyl-tts" checkout --quiet "$TTS_SOURCE_COMMIT"

cat > "$TMP_DIR/vexyl-tts/cloudbuild-klassyfic.yaml" <<'YAML'
steps:
  - name: gcr.io/cloud-builders/docker
    args:
      - build
      - --build-arg
      - HF_TOKEN=$$HF_TOKEN
      - -t
      - ${_IMAGE}
      - .
    secretEnv: [HF_TOKEN]
  - name: gcr.io/cloud-builders/docker
    args: [push, ${_IMAGE}]
availableSecrets:
  secretManager:
    - versionName: projects/$PROJECT_ID/secrets/${_HF_SECRET}/versions/latest
      env: HF_TOKEN
images: [${_IMAGE}]
YAML

gcloud builds submit "$TMP_DIR/vexyl-tts" \
  --config "$TMP_DIR/vexyl-tts/cloudbuild-klassyfic.yaml" \
  --substitutions="_IMAGE=$IMAGE,_HF_SECRET=$HF_SECRET" \
  --timeout=2h \
  --project "$GCP_PROJECT_ID"

gcloud run deploy "$TTS_SERVICE" \
  --image "$IMAGE" \
  --region "$REGION" \
  --project "$GCP_PROJECT_ID" \
  --cpu 4 \
  --memory 8Gi \
  --timeout 3600 \
  --concurrency 1 \
  --min 0 \
  --max 1 \
  --allow-unauthenticated \
  --set-env-vars="VEXYL_TTS_HOST=0.0.0.0,VEXYL_TTS_DEVICE=cpu" \
  --set-secrets="VEXYL_TTS_API_KEY=$API_SECRET:latest" \
  --service-account "$RENDERER_SA"

TTS_URL="$(gcloud run services describe "$TTS_SERVICE" --region "$REGION" --project "$GCP_PROJECT_ID" --format='value(status.url)')"
gcloud run services update "$RENDERER_SERVICE" \
  --region "$REGION" \
  --project "$GCP_PROJECT_ID" \
  --update-env-vars="INDIC_TTS_API_URL=$TTS_URL" \
  --update-secrets="INDIC_TTS_API_KEY=$API_SECRET:latest"

printf '\nIndic TTS service configured: %s\n' "$TTS_URL"
printf 'Renderer now has INDIC_TTS_API_URL and INDIC_TTS_API_KEY configured. No public video publishing was performed.\n'

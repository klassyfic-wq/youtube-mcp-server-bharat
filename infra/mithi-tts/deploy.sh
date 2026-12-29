#!/usr/bin/env bash
set -euo pipefail
PROJECT_ID="${GCP_PROJECT_ID:-crafty-isotope-515315-n7}"
REGION="${GCP_REGION:-asia-south1}"
SERVICE="klassyfic-mithi-tts"
REPOSITORY="klassyfic-media"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPOSITORY}/mithi-tts:latest"
SECRET="klassyfic-mithi-tts-api-key"
RENDERER_SA="klassyfic-renderer@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="klassyfic-indic-tts@${PROJECT_ID}.iam.gserviceaccount.com"
MIN_INSTANCES="${MITHI_MIN_INSTANCES:-0}"
MAX_INSTANCES="${MITHI_MAX_INSTANCES:-1}"
CPU_ALLOCATION_ARGS=()
if [[ "${MITHI_CPU_ALWAYS_ALLOCATED:-false}" == "true" ]]; then CPU_ALLOCATION_ARGS+=(--no-cpu-throttling); fi
if [[ ! "$MIN_INSTANCES" =~ ^[0-9]+$ || ! "$MAX_INSTANCES" =~ ^[1-9][0-9]*$ || "$MIN_INSTANCES" -gt "$MAX_INSTANCES" ]]; then
  echo "MITHI_MIN_INSTANCES must be >= 0 and MITHI_MAX_INSTANCES must be >= 1, with min <= max." >&2
  exit 1
fi

gcloud config set project "$PROJECT_ID" >/dev/null
if ! gcloud secrets describe "$SECRET" --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud secrets create "$SECRET" --project="$PROJECT_ID" --replication-policy=automatic >/dev/null
fi
HAS_ENABLED_VERSION="$(gcloud secrets versions list "$SECRET" --project="$PROJECT_ID" --filter="state=ENABLED" --format="value(name)" | head -n 1)"
if [[ -z "$HAS_ENABLED_VERSION" || "${MITHI_ROTATE_API_KEY:-false}" == "true" ]]; then
  openssl rand -hex 32 | gcloud secrets versions add "$SECRET" --project="$PROJECT_ID" --data-file=- >/dev/null
fi
gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT_ID" --member="serviceAccount:${RUNTIME_SA}" --role="roles/secretmanager.secretAccessor" >/dev/null
gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT_ID" --member="serviceAccount:${RENDERER_SA}" --role="roles/secretmanager.secretAccessor" >/dev/null
gcloud builds submit infra/mithi-tts --project="$PROJECT_ID" --tag "$IMAGE"
gcloud run deploy "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --image="$IMAGE" --cpu=4 --memory=8Gi --concurrency=1 --min="$MIN_INSTANCES" --max="$MAX_INSTANCES" "${CPU_ALLOCATION_ARGS[@]}" --timeout=3600 --port=8080 --service-account="$RUNTIME_SA" --no-allow-unauthenticated --set-secrets="MITHI_TTS_API_KEY=${SECRET}:latest" --set-env-vars="MITHI_CPU_THREADS=4"
gcloud run services add-iam-policy-binding "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --member="serviceAccount:${RENDERER_SA}" --role="roles/run.invoker" >/dev/null
gcloud run services describe "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --format="value(status.url)"

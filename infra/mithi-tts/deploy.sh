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

gcloud config set project "$PROJECT_ID" >/dev/null
if ! gcloud secrets describe "$SECRET" --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud secrets create "$SECRET" --project="$PROJECT_ID" --replication-policy=automatic >/dev/null
fi
openssl rand -hex 32 | gcloud secrets versions add "$SECRET" --project="$PROJECT_ID" --data-file=- >/dev/null
gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT_ID" --member="serviceAccount:${RUNTIME_SA}" --role="roles/secretmanager.secretAccessor" >/dev/null
gcloud builds submit infra/mithi-tts --project="$PROJECT_ID" --tag "$IMAGE"
gcloud run deploy "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --image="$IMAGE" --cpu=4 --memory=8Gi --concurrency=1 --min=1 --max=1 --no-cpu-throttling --timeout=3600 --port=8080 --service-account="$RUNTIME_SA" --no-allow-unauthenticated --set-secrets="MITHI_TTS_API_KEY=${SECRET}:latest" --set-env-vars="MITHI_CPU_THREADS=4"
gcloud run services add-iam-policy-binding "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --member="serviceAccount:${RENDERER_SA}" --role="roles/run.invoker" >/dev/null
gcloud run services describe "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --format="value(status.url)"

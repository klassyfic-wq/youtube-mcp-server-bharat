#!/usr/bin/env bash
set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID}"
: "${HF_TOKEN:?Set HF_TOKEN after accepting the ai4bharat/indic-parler-tts Hugging Face model conditions}"
REGION="${GCP_REGION:-asia-south1}"
RENDERER_SERVICE="${RENDERER_SERVICE:-klassyfic-video-renderer}"
TTS_SERVICE="${TTS_SERVICE:-klassyfic-indic-tts}"
TTS_RUNTIME_SA_NAME="${TTS_RUNTIME_SA_NAME:-klassyfic-indic-tts}"
HF_SECRET="klassyfic-indic-tts-hf-token-$(date +%s)-${RANDOM}"
API_SECRET="${API_SECRET:-klassyfic-indic-tts-api-key}"
IMAGE="${REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/klassyfic/${TTS_SERVICE}:indic-parler-tts"
TTS_SOURCE_COMMIT="a275770a391a87bb6d3a130b0e4b283b5fa42e11"

gcloud config set project "$GCP_PROJECT_ID" >/dev/null
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --project "$GCP_PROJECT_ID" >/dev/null
if ! gcloud artifacts repositories describe klassyfic --location "$REGION" --project "$GCP_PROJECT_ID" >/dev/null 2>&1; then
  gcloud artifacts repositories create klassyfic --repository-format=docker --location "$REGION" --project "$GCP_PROJECT_ID" >/dev/null
fi

ensure_secret() {
  local name="$1"
  if ! gcloud secrets describe "$name" --project "$GCP_PROJECT_ID" >/dev/null 2>&1; then
    gcloud secrets create "$name" --replication-policy=automatic --project "$GCP_PROJECT_ID" >/dev/null
  fi
}

PROJECT_NUMBER="$(gcloud projects describe "$GCP_PROJECT_ID" --format='value(projectNumber)')"
BUILD_SAS=("${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com" "${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" "service-${PROJECT_NUMBER}@gcp-sa-cloudbuild.iam.gserviceaccount.com")
if ! gcloud run services describe "$RENDERER_SERVICE" --region "$REGION" --project "$GCP_PROJECT_ID" >/dev/null 2>&1; then
  echo "Renderer Cloud Run service '$RENDERER_SERVICE' must exist before deploying Indic TTS." >&2
  exit 1
fi
RENDERER_SA="$(gcloud run services describe "$RENDERER_SERVICE" --region "$REGION" --project "$GCP_PROJECT_ID" --format='value(spec.template.spec.serviceAccountName)')"
if [[ -z "$RENDERER_SA" ]]; then
  RENDERER_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
fi
TTS_RUNTIME_SA="${TTS_RUNTIME_SA_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
if ! gcloud iam service-accounts describe "$TTS_RUNTIME_SA" --project "$GCP_PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$TTS_RUNTIME_SA_NAME" --display-name="Klassyfic Indic TTS runtime" --project "$GCP_PROJECT_ID" >/dev/null
fi

gcloud secrets create "$HF_SECRET" --replication-policy=automatic --project "$GCP_PROJECT_ID" >/dev/null
HF_VERSION=""
TMP_DIR=""
cleanup() {
  if [[ -n "${HF_VERSION:-}" ]]; then
    gcloud secrets versions destroy "$HF_VERSION" --secret="$HF_SECRET" --project "$GCP_PROJECT_ID" --quiet >/dev/null 2>&1 || true
  fi
  gcloud secrets delete "$HF_SECRET" --project "$GCP_PROJECT_ID" --quiet >/dev/null 2>&1 || true
  if [[ -n "${TMP_DIR:-}" ]]; then rm -rf "$TMP_DIR"; fi
}
trap cleanup EXIT
HF_VERSION="$(printf '%s' "$HF_TOKEN" | gcloud secrets versions add "$HF_SECRET" --data-file=- --project "$GCP_PROJECT_ID" --format='value(name)' | sed 's#.*/##')"

ensure_secret "$API_SECRET"
if ! gcloud secrets versions list "$API_SECRET" --project "$GCP_PROJECT_ID" --limit=1 --format='value(name)' | grep -q .; then
  openssl rand -hex 32 | gcloud secrets versions add "$API_SECRET" --data-file=- --project "$GCP_PROJECT_ID" >/dev/null
fi


for BUILD_SA in "${BUILD_SAS[@]}"; do
  gcloud secrets add-iam-policy-binding "$HF_SECRET" --member="serviceAccount:$BUILD_SA" --role="roles/secretmanager.secretAccessor" --project "$GCP_PROJECT_ID" >/dev/null || true
  gcloud artifacts repositories add-iam-policy-binding klassyfic --location "$REGION" --member="serviceAccount:$BUILD_SA" --role="roles/artifactregistry.writer" --project "$GCP_PROJECT_ID" >/dev/null || true
  gcloud projects add-iam-policy-binding "$GCP_PROJECT_ID" --member="serviceAccount:$BUILD_SA" --role="roles/logging.logWriter" --quiet >/dev/null || true
done
gcloud secrets add-iam-policy-binding "$API_SECRET" --member="serviceAccount:$RENDERER_SA" --role="roles/secretmanager.secretAccessor" --project "$GCP_PROJECT_ID" >/dev/null
gcloud secrets add-iam-policy-binding "$API_SECRET" --member="serviceAccount:$TTS_RUNTIME_SA" --role="roles/secretmanager.secretAccessor" --project "$GCP_PROJECT_ID" >/dev/null

TMP_DIR="$(mktemp -d)"
git clone --quiet https://github.com/vexyl-ai/vexyl-tts.git "$TMP_DIR/vexyl-tts"
git -C "$TMP_DIR/vexyl-tts" checkout --quiet "$TTS_SOURCE_COMMIT"

# Do not pass the Hugging Face token as a Docker build ARG: build arguments
# can be retained in image history/provenance. Use a BuildKit secret mount.
python3 - "$TMP_DIR/vexyl-tts/Dockerfile" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
text = path.read_text()
if "ARG HF_TOKEN\nRUN HF_TOKEN=${HF_TOKEN} python -c" not in text:
    raise SystemExit("Pinned upstream Dockerfile no longer matches the expected secure-token patch.")
text = text.replace("ARG HF_TOKEN\nRUN HF_TOKEN=${HF_TOKEN} python -c", 'RUN --mount=type=secret,id=hf_token HF_TOKEN="$(cat /run/secrets/hf_token)" HF_TOKEN_PATH=/tmp/hf-token python -c', 1)
# sentencepiece 0.2.x ships generated protobuf code that imports runtime_version;
# pin a compatible protobuf runtime after requirements install to avoid older transitive pins.
needle = "RUN pip install --no-cache-dir -r requirements.txt"
if needle not in text:
    raise SystemExit("Pinned upstream Dockerfile requirements install line was not found; refusing an unsafe patch.")
text = text.replace(needle, needle + '\\n\\n# Keep sentencepiece generated-code runtime compatible.\\nRUN pip install --no-cache-dir "protobuf==5.29.5"', 1)
# Pin a known-compatible CPU PyTorch pair; floating latest torch removed APIs used by the upstream DAC dependency.
import re
text, replacements = re.subn(
    r"(?m)^(\s*)torch\s+torchaudio\s*\\$",
    r"\1torch==2.5.1+cpu torchaudio==2.5.1+cpu \\",
    text,
    count=1,
)
if replacements != 1:
    raise SystemExit("Pinned upstream Dockerfile PyTorch dependency line was not found; refusing an unsafe patch.")
text = text.replace('AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)"', 'AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)" && rm -f /tmp/hf-token', 1)
if not text.startswith("# syntax=docker/dockerfile:1.7"):
    text = "# syntax=docker/dockerfile:1.7\n" + text
path.write_text(text)
PY

cat > "$TMP_DIR/vexyl-tts/cloudbuild-klassyfic.yaml" <<'YAML'
steps:
  - name: gcr.io/cloud-builders/docker
    env: [DOCKER_BUILDKIT=1]
    args:
      - build
      - --secret
      - id=hf_token,env=HF_TOKEN
      - -t
      - ${_IMAGE}
      - .
    secretEnv: [HF_TOKEN]
  - name: gcr.io/cloud-builders/docker
    args: [push, "${_IMAGE}"]
availableSecrets:
  secretManager:
    - versionName: projects/$PROJECT_ID/secrets/${_HF_SECRET}/versions/latest
      env: HF_TOKEN
images: ["${_IMAGE}"]
YAML

gcloud builds submit "$TMP_DIR/vexyl-tts" \
  --config "$TMP_DIR/vexyl-tts/cloudbuild-klassyfic.yaml" \
  --substitutions="_IMAGE=$IMAGE,_HF_SECRET=$HF_SECRET" \
  --timeout=2h \
  --project "$GCP_PROJECT_ID"

# The model is baked into the image; destroy only the temporary version added by this run.
gcloud secrets versions destroy "$HF_VERSION" --secret="$HF_SECRET" --project "$GCP_PROJECT_ID" --quiet
HF_VERSION=""

gcloud run deploy "$TTS_SERVICE" \
  --image "$IMAGE" \
  --region "$REGION" \
  --project "$GCP_PROJECT_ID" \
  --cpu 4 \
  --memory 8Gi \
  --timeout 3600 \
  --concurrency 1 \
  --min 1 \
  --max 1 \
  --no-cpu-throttling \
  --cpu-boost \
  --startup-probe="httpGet.path=/health,httpGet.port=8080,initialDelaySeconds=0,timeoutSeconds=5,periodSeconds=10,failureThreshold=60" \
  --no-allow-unauthenticated \
  --set-env-vars="VEXYL_TTS_HOST=0.0.0.0,VEXYL_TTS_DEVICE=cpu" \
  --set-secrets="VEXYL_TTS_API_KEY=$API_SECRET:latest" \
  --service-account "$TTS_RUNTIME_SA"

TTS_URL="$(gcloud run services describe "$TTS_SERVICE" --region "$REGION" --project "$GCP_PROJECT_ID" --format='value(status.url)')"
gcloud run services add-iam-policy-binding "$TTS_SERVICE" \
  --region "$REGION" \
  --project "$GCP_PROJECT_ID" \
  --member="serviceAccount:$RENDERER_SA" \
  --role="roles/run.invoker" >/dev/null
# Character-library write locks are process-local; cap the control-plane renderer at one instance until distributed locking is deployed.
gcloud run services update "$RENDERER_SERVICE" \
  --region "$REGION" \
  --project "$GCP_PROJECT_ID" \
  --max 1 \
  --update-env-vars="INDIC_TTS_API_URL=$TTS_URL" \
  --update-secrets="INDIC_TTS_API_KEY=$API_SECRET:latest"

printf '\nIndic TTS service configured: %s\n' "$TTS_URL"
printf 'Renderer now has INDIC_TTS_API_URL and INDIC_TTS_API_KEY configured. No public video publishing was performed.\n'

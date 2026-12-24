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
# The pinned VEXYL-TTS tokenizer ships protobuf 7.36.1 generated code;
# keep the runtime on the same version to avoid generated-code/runtime mismatch.
needle = "RUN pip install --no-cache-dir -r requirements.txt"
if needle not in text:
    raise SystemExit("Pinned upstream Dockerfile requirements install line was not found; refusing an unsafe patch.")
text = text.replace(needle, needle + '\n\n# Keep sentencepiece generated-code runtime compatible.\nRUN pip install --no-cache-dir "protobuf==7.36.1"', 1)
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


# Start the HTTP/WebSocket server before loading the large model. Cloud Run's
# startup probe must be able to reach /health while model loading/warm-up runs.
python3 - "$TMP_DIR/vexyl-tts/vexyl_tts_server.py" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
text = path.read_text()

old_globals = """model          = None
tokenizer      = None
desc_tokenizer = None
device         = None
"""
new_globals = """model          = None
tokenizer      = None
desc_tokenizer = None
device         = None
model_ready    = False
model_load_error = None
"""
if old_globals not in text:
    raise SystemExit("Model global declarations changed; refusing startup patch.")
text = text.replace(old_globals, new_globals, 1)

old_health = '''            "status":             "ok",
            "model":              "indic-parler-tts",
            "device":             device,
'''
new_health = '''            "status":             "ok" if model_ready else "starting",
            "model":              "indic-parler-tts",
            "model_ready":        model_ready,
            "model_load_error":   model_load_error,
            "device":             device,
'''
if old_health not in text:
    raise SystemExit("Health response block changed; refusing startup patch.")
text = text.replace(old_health, new_health, 1)

old_ws_gate = '''    # API key check — skip if no key configured
    if API_KEY:
'''
new_ws_gate = '''    # Keep the startup probe independent of model loading, but do not accept
    # synthesis/WebSocket traffic until the model and warm-up are complete.
    if not model_ready:
        return _json_response(connection, HTTPStatus.SERVICE_UNAVAILABLE, {
            "status": "starting",
            "model_ready": False,
            "error": model_load_error or "TTS model is loading",
        })

    # API key check — skip if no key configured
    if API_KEY:
'''
if old_ws_gate not in text:
    raise SystemExit("WebSocket readiness insertion point changed; refusing startup patch.")
text = text.replace(old_ws_gate, new_ws_gate, 1)

old_post_gate = '''            if path == "/batch/synthesize":
                await self._handle_batch_synthesize(headers, body)
'''
new_post_gate = '''            if not model_ready:
                self._send_json_response(503, "Service Unavailable", {
                    "status": "starting",
                    "model_ready": False,
                    "error": model_load_error or "TTS model is loading",
                })
                return

            if path == "/batch/synthesize":
                await self._handle_batch_synthesize(headers, body)
'''
if old_post_gate not in text:
    raise SystemExit("Batch readiness insertion point changed; refusing startup patch.")
text = text.replace(old_post_gate, new_post_gate, 1)

start = text.index("async def main():")
end = text.index("\ndef _handle_signal(", start)
new_main = '''async def _initialize_model():
    """Load and warm the model without blocking the HTTP health endpoint."""
    global model_ready, model_load_error
    try:
        log.info("Starting background Parler-TTS model loading...")
        await asyncio.to_thread(load_model)
        log.info("Running warm-up inference...")
        await asyncio.to_thread(_synthesize_sync, "Hello", "en-IN", "default")
        await asyncio.to_thread(
            _synthesize_sync,
            "This is a longer warm-up sentence for CUDA kernel warmup.",
            "en-IN",
            "default",
        )
        model_ready = True
        log.info("Warm-up complete; Indic Parler-TTS is ready.")
    except Exception as exc:
        model_load_error = f"{type(exc).__name__}: {exc}"
        log.exception("Indic Parler-TTS model initialization failed")


async def main():
    global _conn_semaphore, _server_start_time, _batch_queue
    global _batch_worker_task, _batch_cleanup_task

    _conn_semaphore = asyncio.Semaphore(MAX_CONNECTIONS)
    _server_start_time = time.time()
    _batch_queue = asyncio.Queue()

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, lambda s=sig: _handle_signal(s, stop_event))

    # Start HTTP health handling immediately. Model load and warm-up run in a
    # worker thread so /health remains responsive throughout initialization.
    async with websockets.serve(
        _limited_handler,
        HOST,
        PORT,
        max_size=512 * 1024,
        ping_interval=30,
        ping_timeout=10,
        close_timeout=5,
        process_request=_process_request,
        create_connection=BatchCapableConnection,
    ) as server:
        log.info(f"VEXYL-TTS health server listening on {HOST}:{PORT}; model loading in background")
        _batch_worker_task = asyncio.create_task(_batch_worker())
        _batch_cleanup_task = asyncio.create_task(_batch_cleanup_loop())
        model_task = asyncio.create_task(_initialize_model())

        await stop_event.wait()

        log.info("Shutting down...")
        model_task.cancel()
        _batch_worker_task.cancel()
        _batch_cleanup_task.cancel()
        for task in (model_task, _batch_worker_task, _batch_cleanup_task):
            try:
                await task
            except asyncio.CancelledError:
                pass
            except Exception:
                log.exception("Background task failed during shutdown")

        server.close()
        await server.wait_closed()
        log.info("Server stopped cleanly")

'''
text = text[:start] + new_main + text[end+1:]

# Normalize secret whitespace and log only non-secret auth metadata for diagnosis.
old_api_key = 'API_KEY         = os.getenv("VEXYL_TTS_API_KEY", "")'
new_api_key = 'API_KEY = os.getenv("VEXYL_TTS_API_KEY", "").strip()'
if old_api_key not in text:
    raise SystemExit("API key configuration changed; refusing auth patch.")
text = text.replace(old_api_key, new_api_key, 1)

old_batch_auth = '''                client_key = headers.get("x-api-key", "")
                if not hmac.compare_digest(client_key, API_KEY):
                    self._send_json_response(403, "Forbidden",
                                             {"error": "Invalid or missing API key"})
                    return
'''
new_batch_auth = '''                client_key = headers.get("x-api-key", "").strip()
                if not hmac.compare_digest(client_key, API_KEY):
                    log.warning(
                        "[batch] API key rejected (configured=%s, supplied=%s, configured_len=%d, supplied_len=%d)",
                        bool(API_KEY), bool(client_key), len(API_KEY), len(client_key),
                    )
                    self._send_json_response(403, "Forbidden",
                                             {"error": "Invalid or missing API key"})
                    return
'''
if old_batch_auth not in text:
    raise SystemExit("Batch API key validation changed; refusing auth patch.")
text = text.replace(old_batch_auth, new_batch_auth, 1)

old_http_auth = '''        client_key = request.headers.get("X-API-Key", "")
        if not hmac.compare_digest(client_key, API_KEY):
            log.warning(f"Rejected connection — invalid or missing API key from {request.headers.get('Host', 'unknown')}")
            return connection.respond(HTTPStatus.FORBIDDEN, "Invalid or missing API key")
'''
new_http_auth = '''        client_key = request.headers.get("X-API-Key", "").strip()
        if not hmac.compare_digest(client_key, API_KEY):
            log.warning(
                "Rejected connection — invalid or missing API key "
                "(configured=%s, supplied=%s, configured_len=%d, supplied_len=%d, host=%s)",
                bool(API_KEY), bool(client_key), len(API_KEY), len(client_key),
                request.headers.get("Host", "unknown"),
            )
            return connection.respond(HTTPStatus.FORBIDDEN, "Invalid or missing API key")
'''
if old_http_auth not in text:
    raise SystemExit("HTTP API key validation changed; refusing auth patch.")
text = text.replace(old_http_auth, new_http_auth, 1)

path.write_text(text)
print("Patched async startup, health readiness reporting, and 503 guards.")
PY
python3 - "$TMP_DIR/vexyl-tts/vexyl_tts_server.py" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
text = path.read_text()

needle = '    log.info(f"Loading ai4bharat/indic-parler-tts on {device}...")\n'
replacement = """    # Parler-TTS was previously loaded as FP16 even on CPU. Most Cloud Run
    # CPU hosts do not accelerate FP16 well; use optimized FP32 CPU kernels.
    # Keep FP16 for CUDA/MPS where it is supported and beneficial.
    cpu_threads = max(1, int(os.getenv("VEXYL_TTS_CPU_THREADS", "4")))
    if device == "cpu":
        torch.set_num_threads(cpu_threads)
        try:
            torch.set_num_interop_threads(1)
        except RuntimeError:
            log.warning("PyTorch inter-op thread pool was already initialized")
    model_dtype = torch.float16 if device in ("cuda", "mps") else torch.float32
    log.info(
        "Inference configuration: device=%s dtype=%s cpu_threads=%s",
        device, model_dtype, cpu_threads if device == "cpu" else "n/a",
    )
    log.info(f"Loading ai4bharat/indic-parler-tts on {device}...")
"""
if text.count(needle) != 1:
    raise SystemExit("Pinned upstream model-loader insertion point changed; refusing CPU optimization patch.")
text = text.replace(needle, replacement, 1)

count = text.count("torch_dtype=torch.float16,")
if count != 2:
    raise SystemExit(f"Expected two pinned model dtype arguments, found {count}; refusing unsafe patch.")
text = text.replace("torch_dtype=torch.float16,", "torch_dtype=model_dtype,")

path.write_text(text)
print("Patched CPU inference to FP32 and bounded PyTorch CPU threads.")
PY

python3 -m py_compile "$TMP_DIR/vexyl-tts/vexyl_tts_server.py"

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
  --set-env-vars="VEXYL_TTS_HOST=0.0.0.0,VEXYL_TTS_DEVICE=cpu,VEXYL_TTS_CPU_THREADS=4,OMP_NUM_THREADS=4,MKL_NUM_THREADS=4,OPENBLAS_NUM_THREADS=1,TOKENIZERS_PARALLELISM=false" \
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

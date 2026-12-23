# Mithi v2 Flash TTS for Klassyfic

Optional self-hosted Marathi, Hindi and Indian-English TTS candidate. The model is 99.1M parameters / approximately 199 MB, outputs 24 kHz mono WAV, and is Apache-2.0. It supports CPU execution and exposes 10 fixed voices. The model card notes flatter prosody and possible faster-than-natural Marathi delivery; benchmark and listen before production rollout.

## Build and deploy

From repository root, create the secret once and deploy the private service:

```bash
export GCP_PROJECT_ID=crafty-isotope-515315-n7
export GCP_REGION=asia-south1
openssl rand -hex 32 | gcloud secrets create klassyfic-mithi-tts-api-key --project="$GCP_PROJECT_ID" --replication-policy=automatic --data-file=-
gcloud builds submit infra/mithi-tts --project="$GCP_PROJECT_ID" --tag "$GCP_REGION-docker.pkg.dev/$GCP_PROJECT_ID/klassyfic-media/mithi-tts:latest"
gcloud run deploy klassyfic-mithi-tts --project="$GCP_PROJECT_ID" --region="$GCP_REGION" --image="$GCP_REGION-docker.pkg.dev/$GCP_PROJECT_ID/klassyfic-media/mithi-tts:latest" --cpu=4 --memory=8Gi --concurrency=1 --min=1 --max=1 --no-cpu-throttling --timeout=3600 --port=8080 --set-secrets="MITHI_TTS_API_KEY=klassyfic-mithi-tts-api-key:latest" --set-env-vars="MITHI_CPU_THREADS=4"
```

Grant the renderer service identity `roles/run.invoker` on this service. Configure both the renderer dispatcher and renderer Job with `MITHI_TTS_API_URL` (the service URL), `MITHI_TTS_API_KEY` from Secret Manager, and optionally `MITHI_TTS_VOICE` (default `charvi`). Do not put the key in source control or logs.

## API

- `GET /health` — model readiness; Cloud Run IAM should keep the service private.
- `POST /synthesize` — JSON `{ "text": "...", "lang": "mr|hi|en", "voice": "charvi" }`, authenticated with Cloud Run IAM plus `X-API-Key`; returns WAV bytes.

The service loads the model in a background thread and does not report ready until loading succeeds. Synthesis is serialized to avoid CPU oversubscription. A health-ready response is not a speed/quality certification: measure real Marathi 5-, 100- and 500-character samples before switching production traffic.

## Model limitations

Mithi's model card reports flatter intonation than natural speech, faster-than-natural delivery in Marathi, and occasional mispronunciation of rare names and loanwords. It has no published MOS evaluation. This is a candidate to benchmark against the existing Parler service, not a pre-verified quality replacement.

Model: https://huggingface.co/Oomni/mithi-v2-flash
License: Apache-2.0. Preserve the model license and acknowledgements when redistributing images.

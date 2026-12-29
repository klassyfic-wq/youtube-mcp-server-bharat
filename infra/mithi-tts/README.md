# Mithi v2 Flash TTS for Klassyfic

Optional self-hosted Marathi, Hindi and Indian-English TTS candidate. The model is 99.1M parameters / approximately 199 MB, outputs 24 kHz mono WAV, and is Apache-2.0. It supports CPU execution and exposes 10 fixed voices. The model card notes flatter prosody and possible faster-than-natural Marathi delivery; benchmark and listen before production rollout.

## Build and deploy

From repository root:

```bash
GCP_PROJECT_ID=crafty-isotope-515315-n7 GCP_REGION=asia-south1 MITHI_MIN_INSTANCES=0 bash infra/mithi-tts/deploy.sh > mithi-deploy.log 2>&1
cat mithi-deploy.log
```

The script creates the Mithi API key only when no enabled version exists, builds the image, deploys a private Cloud Run service with 4 vCPU / 8 GiB, and grants the renderer service identity `roles/run.invoker` plus `roles/secretmanager.secretAccessor` for the API-key secret. The Mithi runtime identity also receives `roles/secretmanager.secretAccessor`. It defaults to zero warm instances to avoid idle charges; expect a cold-start delay while the model loads. Set `MITHI_MIN_INSTANCES=1` only when you explicitly accept ongoing idle-instance costs. Set `MITHI_MAX_INSTANCES` to control scaling. Set `MITHI_CPU_ALWAYS_ALLOCATED=true` only when you need background CPU allocation and accept its cost. API-key rotation is opt-in with `MITHI_ROTATE_API_KEY=true`. The script does not change renderer traffic or its environment.

After benchmarking, configure both the renderer dispatcher service and renderer Job with `MITHI_TTS_API_URL` (the service URL), `MITHI_TTS_API_KEY` from Secret Manager, and optionally `MITHI_TTS_VOICE` (default `charvi`). Do not put the key in source control or logs. Do not switch production traffic until audio quality and CPU latency pass the benchmark.

## API

- `GET /health` — model readiness; Cloud Run IAM should keep the service private.
- `POST /synthesize` — JSON `{ "text": "...", "lang": "mr|hi|en", "voice": "charvi" }`, authenticated with Cloud Run IAM plus `X-API-Key`; returns WAV bytes.

The service loads the model in a background thread and does not report ready until loading succeeds. Synthesis is serialized to avoid CPU oversubscription. A health-ready response is not a speed/quality certification: measure real Marathi 5-, 100- and 500-character samples before switching production traffic.

## Model limitations

Mithi's model card reports flatter intonation than natural speech, faster-than-natural delivery in Marathi, and occasional mispronunciation of rare names and loanwords. It has no published MOS evaluation. This is a candidate to benchmark against the existing Parler service, not a pre-verified quality replacement.

Model: https://huggingface.co/Oomni/mithi-v2-flash
License: Apache-2.0. Preserve the model license and acknowledgements when redistributing images.

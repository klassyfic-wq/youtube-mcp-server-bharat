# Self-hosted Indic TTS for Klassyfic

Klassyfic can call a self-hosted VEXYL-TTS service backed by AI4Bharat Indic Parler-TTS. This enables Marathi, Hindi and Indian English voice generation without per-character cloud TTS billing.

## Requirements

- GCP project with Cloud Run, Cloud Build, Artifact Registry and Secret Manager enabled.
- Hugging Face account; accept the model access conditions for ai4bharat/indic-parler-tts before creating a token.
- A Hugging Face token supplied only as the HF_TOKEN environment variable when running the deployment script.
- The TTS model needs roughly 6 GB of disk and 4–6 GB RAM for CPU inference. The deployment script uses 4 vCPU, 8 GiB memory, concurrency 1, and one warm instance with CPU always allocated so the upstream in-memory batch worker can finish after the submit request returns. This creates ongoing Cloud Run compute charges while provisioned; it is not scale-to-zero.
- CPU inference can be slow. Keeping one warm instance avoids repeated model cold starts and makes the in-memory batch queue viable, but incurs ongoing Cloud Run compute costs even when idle, in addition to Cloud Build/storage costs. The service has no per-request TTS API fee.

## Deploy

From the repository root:

```bash
export GCP_PROJECT_ID=crafty-isotope-515315-n7
export GCP_REGION=asia-south1
export HF_TOKEN=hf_your_accepted_model_access_token
bash infra/indic-tts/deploy.sh
```

The script:
1. Creates a uniquely named temporary Secret Manager resource for this deployment and deletes it (including its build-token version and temporary IAM bindings) after the image build succeeds or fails. Existing user secrets are not modified. The token is not injected into the running service. The Cloud Build step mounts it as a BuildKit secret during model download; it is not passed as a Docker build argument.
2. Pins VEXYL-TTS source to commit `a275770a391a87bb6d3a130b0e4b283b5fa42e11`.
3. Stores a generated internal API key in Secret Manager.
4. Builds the upstream CPU Docker image with Cloud Build.
5. Deploys a single warm, IAM-private Cloud Run service named `klassyfic-indic-tts` with CPU always allocated; this keeps its in-memory batch worker available between submit and poll requests.
6. Grants only the renderer service identity `roles/run.invoker` and configures the renderer with `INDIC_TTS_API_URL` and `INDIC_TTS_API_KEY`. The renderer obtains a short-lived Google identity token from the Cloud Run metadata server for service calls. The script also caps the renderer control-plane service at one instance because character-library write locks are currently process-local; rendering itself remains in Cloud Run Jobs.

The VEXYL service requires Cloud Run IAM authentication and a generated X-API-Key for synthesis endpoints. Only the renderer service identity is granted `roles/run.invoker`; requests carry a short-lived Google identity token plus the API key. Do not expose or log the API key.

## Runtime behavior

The renderer prefers INDIC_TTS_API_URL when configured. The current MCP adapter supports:
- Marathi -> mr-IN
- Hindi -> hi-IN
- English -> en-IN
- Voice styles: default, warm, formal

If the Indic service is not configured, the renderer can use Piper when a compatible local voice model is provisioned. It never falls back to a paid TTS provider.

## Licensing and model access

- VEXYL-TTS wrapper source is Apache-2.0.
- AI4Bharat Indic Parler-TTS model is Apache-2.0 and supports Marathi; Hugging Face requires the user to accept the model's access conditions before downloading.
- Verify upstream source/model terms and third-party notices before redistributing the image.
- Model and infrastructure costs are separate from API billing.

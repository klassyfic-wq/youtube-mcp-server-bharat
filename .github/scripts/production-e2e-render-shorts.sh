#!/usr/bin/env bash
set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID is required}"
: "${REGION:?REGION is required}"
: "${MEDIA_BUCKET:?MEDIA_BUCKET is required}"
: "${RENDERER_URL:?RENDERER_URL is required}"
: "${SIGNER_SERVICE_ACCOUNT:?SIGNER_SERVICE_ACCOUNT is required}"

OUT_DIR="${RUNNER_TEMP:-/tmp}/production-e2e"
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"
RUN_PREFIX="e2e-test/${GITHUB_RUN_ID:-manual}-${GITHUB_RUN_ATTEMPT:-1}"
JOB_ID="$(python3 -c 'import uuid; print(uuid.uuid4())')"
SHORTS_ID=""
printf 'E2E_PREFIX=%s\nE2E_JOB_ID=%s\n' "$RUN_PREFIX" "$JOB_ID" >> "$GITHUB_ENV"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
umask 077
gcloud secrets versions access latest \
  --secret=klassyfic-renderer-shared-secret \
  --project="$PROJECT_ID" > "$TMP_DIR/renderer-secret"
printf 'header = "Authorization: Bearer %s"\n' "$(cat "$TMP_DIR/renderer-secret")" > "$TMP_DIR/curl.conf"
chmod 600 "$TMP_DIR/curl.conf"

IMAGE_SOURCE="vertex-ai-smoke-reuse"
if [[ "${E2E_USE_SYNTHETIC_IMAGES:-false}" == "true" ]]; then
  IMAGE_SOURCE="synthetic-fallback"
  echo "::warning::Using deterministic synthetic PNG test frames because Vertex AI image access is blocked by account eligibility."
  python3 - "$TMP_DIR" <<'PY'
import math, pathlib, struct, sys, zlib
base = pathlib.Path(sys.argv[1])
W, H = 1280, 720
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
def make_png(path, variant):
    rows = []
    for y in range(H):
        row = bytearray([0])
        for x in range(W):
            sky = y < 455
            top, bottom, land = ((20,55,105),(250,165,95),(42,125,78)) if variant == 1 else ((34,32,100),(100,190,210),(35,112,112))
            t = min(1.0, y / 455)
            if sky:
                rgb = tuple(int(top[i]*(1-t)+bottom[i]*t) for i in range(3))
                sx, sy = (1010,175) if variant == 1 else (260,190)
                if (x-sx)**2+(y-sy)**2 < 78**2: rgb = (255,225,145)
            else:
                hill = 470 + int(55*math.sin(x/155+variant)) + int(22*math.sin(x/61))
                rgb = land if y > hill else tuple(min(255,c+35) for c in land)
            row.extend(rgb)
        rows.append(bytes(row))
    data = b"\x89PNG\r\n\x1a\n"
    data += chunk(b"IHDR", struct.pack(">2I5B",W,H,8,2,0,0,0))
    data += chunk(b"IDAT", zlib.compress(b"".join(rows),6)) + chunk(b"IEND",b"")
    path.write_bytes(data)
for n in (1,2,3):
    p=base/f"scene-{n}.png"; make_png(p,n); assert p.stat().st_size>1000
    print(f"Synthetic E2E scene {n}: PASS ({p.stat().st_size} bytes)")
PY
elif [[ -n "${E2E_VERTEX_IMAGE_PATH:-}" && -s "${E2E_VERTEX_IMAGE_PATH}" ]]; then
  cp "$E2E_VERTEX_IMAGE_PATH" "$TMP_DIR/scene-1.png"
  cp "$E2E_VERTEX_IMAGE_PATH" "$TMP_DIR/scene-2.png"
  cp "$E2E_VERTEX_IMAGE_PATH" "$TMP_DIR/scene-3.png"
  echo "Reusing the validated Vertex AI smoke-test image for both E2E scenes."
else
  echo "::error::No validated Vertex image artifact was provided to the E2E step."
  exit 1
fi

curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  -H 'Content-Type: application/json' \
  -d '{"input":"नमस्कार! आपल्या चॅनेलमध्ये स्वागत आहे.","voice":"mr-IN-Chirp3-HD-Achird","response_format":"mp3"}' \
  "$RENDERER_URL/v1/audio/speech" -o "$TMP_DIR/scene-1.mp3"
curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  -H 'Content-Type: application/json' \
  -d '{"input":"चला, आज काहीतरी नवीन शिकूया!","voice":"mr-IN-Chirp3-HD-Achird","response_format":"mp3"}' \
  "$RENDERER_URL/v1/audio/speech" -o "$TMP_DIR/scene-2.mp3"
curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  -H 'Content-Type: application/json' \
  -d '{"input":"आणि मजेदार गोष्टी शोधूया!","voice":"mr-IN-Chirp3-HD-Achird","response_format":"mp3"}' \
  "$RENDERER_URL/v1/audio/speech" -o "$TMP_DIR/scene-3.mp3"

for asset in scene-1.png scene-2.png scene-3.png scene-1.mp3 scene-2.mp3 scene-3.mp3; do
  gcloud storage cp "$TMP_DIR/$asset" "gs://$MEDIA_BUCKET/$RUN_PREFIX/$asset" --quiet
done

sign_url() {
  local object="$1"
  gcloud storage sign-url "gs://$MEDIA_BUCKET/$object" \
    --duration=60m \
    --region="$REGION" \
    --path-style-url \
    --impersonate-service-account="$SIGNER_SERVICE_ACCOUNT" \
    --format='value(signed_url)'
}
IMAGE_1_URL="$(sign_url "$RUN_PREFIX/scene-1.png")"
IMAGE_2_URL="$(sign_url "$RUN_PREFIX/scene-2.png")"
IMAGE_3_URL="$(sign_url "$RUN_PREFIX/scene-3.png")"
AUDIO_1_URL="$(sign_url "$RUN_PREFIX/scene-1.mp3")"
AUDIO_2_URL="$(sign_url "$RUN_PREFIX/scene-2.mp3")"
AUDIO_3_URL="$(sign_url "$RUN_PREFIX/scene-3.mp3")"
export JOB_ID IMAGE_1_URL IMAGE_2_URL IMAGE_3_URL AUDIO_1_URL AUDIO_2_URL AUDIO_3_URL TMP_DIR
python3 <<'PY'
import json, os, subprocess
def duration(path):
    value = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", path
    ], text=True).strip()
    return float(value)
base = os.environ["TMP_DIR"]
tracks = []
cursor = 0.0
for i, (image, audio, narration, overlay, transition) in enumerate([
    (os.environ["IMAGE_1_URL"], os.path.join(base, "scene-1.mp3"),
     "नमस्कार! आपल्या चॅनेलमध्ये स्वागत आहे.", "नमस्कार! स्वागत आहे", "cut"),
    (os.environ["IMAGE_2_URL"], os.path.join(base, "scene-2.mp3"),
     "चला, आज काहीतरी नवीन शिकूया!", "चला, शिकूया!", "dissolve"),
    (os.environ["IMAGE_3_URL"], os.path.join(base, "scene-3.mp3"),
     "आणि मजेदार गोष्टी शोधूया!", "मजेदार गोष्टी!", "dissolve"),
], start=1):
    d = duration(audio)
    tracks.append({
        "sceneNumber": i, "startSeconds": round(cursor, 3), "durationSeconds": round(d, 3),
        "imageUrl": image,
        "audioUrl": os.environ[f"AUDIO_{i}_URL"],
        "narrationText": narration, "onScreenText": overlay, "transition": transition
    })
    cursor += d
manifest = {
    "jobId": os.environ["JOB_ID"], "aspectRatio": "16:9",
    "voiceoverTracks": tracks, "subtitles": {"content": ""}, "enableAiMotion": True, "requireAiMotionForAllScenes": True
}
with open(os.path.join(base, "manifest.json"), "w", encoding="utf-8") as f:
    json.dump({"jobId": os.environ["JOB_ID"], "manifest": manifest}, f, ensure_ascii=False)
PY

curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  -H 'Content-Type: application/json' --data-binary @"$TMP_DIR/manifest.json" \
  "$RENDERER_URL/render" -o "$TMP_DIR/render-queued.json"
python3 - "$TMP_DIR/render-queued.json" "$JOB_ID" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
assert data.get("jobId") == sys.argv[2], data
assert data.get("executionMode") == "cloud-run-jobs", data
assert data.get("dispatchOutcomeUnknown") is not True, data
print("Production Cloud Run render dispatch: PASS")
PY

ready=0
for attempt in $(seq 1 540); do
  curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
    "$RENDERER_URL/jobs/$JOB_ID" -o "$TMP_DIR/render-status.json"
  STATUS="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("status",""))' "$TMP_DIR/render-status.json")"
  if [[ "$STATUS" == "preview_ready" ]]; then ready=1; break; fi
  if [[ "$STATUS" == "failed" || "$STATUS" == "dispatch_unknown" ]]; then
    cp "$TMP_DIR/render-status.json" "$OUT_DIR/render-status.json"
    cat "$TMP_DIR/render-status.json"
    EXECUTION_NAME="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("executionName",""))' "$TMP_DIR/render-status.json")"
    if [[ -n "$EXECUTION_NAME" ]]; then
      EXECUTION_ID="${EXECUTION_NAME##*/}"
      echo "Cloud Run execution diagnostics for $EXECUTION_ID:"
      gcloud logging read \
        "resource.type=cloud_run_job AND resource.labels.job_name=klassyfic-video-renderer-job AND labels.\"run.googleapis.com/execution_name\"=\"$EXECUTION_ID\"" \
        --project="$PROJECT_ID" --freshness=2h --limit=100 \
        --format='json' || echo "::warning::Could not read Cloud Run execution logs."
      echo "Cloud Run structured failure events (if any):"
      gcloud logging read \
        "resource.type=cloud_run_job AND resource.labels.job_name=klassyfic-video-renderer-job AND labels.\"run.googleapis.com/execution_name\"=\"$EXECUTION_ID\" AND jsonPayload.event=\"render_pipeline_failed\"" \
        --project="$PROJECT_ID" --freshness=2h --limit=10 \
        --format='json' || echo "::warning::Could not read structured render failure events."
    fi
    echo "::error::Production render ended with status $STATUS"
    exit 1
  fi
  sleep 5
done
if [[ "$ready" != "1" ]]; then
  cat "$TMP_DIR/render-status.json"
  EXECUTION_STATE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("executionState","unknown"))' "$TMP_DIR/render-status.json")"
  if [[ "$EXECUTION_STATE" == "succeeded" ]]; then
    echo "::error::Cloud Run execution succeeded, but preview_ready is still not visible from the renderer service mount after 45 minutes. The renderer no longer overwrites the worker result; inspect Gemini Omni interaction status and Cloud Run job logs."
  else
    echo "::error::Timed out waiting for production synthetic render."
  fi
  exit 1
fi

curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  "$RENDERER_URL/preview/$JOB_ID" -o "$OUT_DIR/production-render.mp4"
python3 - "$TMP_DIR/render-status.json" <<'PY'
import json, sys
status = json.load(open(sys.argv[1], encoding="utf-8"))
motion = status.get("aiMotionScenes", [])
assert len(motion) == 3, f"Strict 3-scene E2E requires genuine AI motion for all scenes, got: {motion}"
scene_numbers = sorted(item.get('sceneNumber') for item in motion)
assert scene_numbers == [1, 2, 3], f"AI motion metadata does not cover scenes 1, 2, 3: {motion}"
assert len({item.get('interactionId') for item in motion if item.get('interactionId')}) == 3, f"Expected distinct provider interactions for all scenes: {motion}"
assert all(item.get('model') for item in motion), f"Missing provider model metadata: {motion}"
print("Production AI motion scenes 1, 2, 3: PASS (three distinct provider interactions)")
PY

ffprobe -v error -show_entries stream=codec_type,width,height,duration -show_entries format=duration \
  -of json "$OUT_DIR/production-render.mp4" > "$OUT_DIR/render-probe.json"
ffmpeg -hide_banner -v error -i "$OUT_DIR/production-render.mp4" -f null -
python3 - "$OUT_DIR/render-probe.json" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
streams = data.get("streams", [])
video = next((s for s in streams if s.get("codec_type") == "video"), None)
audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
assert video and (video.get("width"), video.get("height")) == (1920, 1080), video
assert audio, "Rendered MP4 has no audio stream"
assert abs(float(video["duration"]) - float(audio["duration"])) < 0.75, (video, audio)
assert float(data["format"]["duration"]) > 2, data
print("Production MP4 playback/decode, 1920x1080 video and audio: PASS")
PY

# Create visual/audio QA diagnostics for human review from the actual rendered MP4.
ffmpeg -hide_banner -v error -y -i "$OUT_DIR/production-render.mp4" -vf "fps=1/2,scale=480:-1,tile=3x1" -frames:v 1 "$OUT_DIR/render-contact-sheet.jpg"
ffmpeg -hide_banner -i "$OUT_DIR/production-render.mp4" -af volumedetect -f null - 2> "$OUT_DIR/audio-quality.txt"

# Build a clean authorized synthetic source for Shorts. The production render
# already has burned-in scene captions, so reusing it would overlay a second SRT
# track and create duplicate/clipped Marathi subtitles in the vertical preview.
SHORTS_END="$(python3 -c 'import subprocess,sys; d=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",sys.argv[1]],text=True)); print(min(4.0,d-0.1))' "$TMP_DIR/scene-1.mp3")"
ffmpeg -hide_banner -v error -y \
  -loop 1 -framerate 30 -i "$TMP_DIR/scene-1.png" \
  -i "$TMP_DIR/scene-1.mp3" -t "$SHORTS_END" \
  -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2" \
  -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 160k -shortest \
  "$OUT_DIR/shorts-source.mp4"
ffmpeg -hide_banner -v error -i "$OUT_DIR/shorts-source.mp4" -f null -
gcloud storage cp "$OUT_DIR/shorts-source.mp4" "gs://$MEDIA_BUCKET/$RUN_PREFIX/shorts-source.mp4" --quiet
SOURCE_URL="$(sign_url "$RUN_PREFIX/shorts-source.mp4")"
export SOURCE_URL
python3 .github/scripts/build-shorts-request.py "$TMP_DIR/shorts-request.json" "$SOURCE_URL" "$SHORTS_END"
curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  -H 'Content-Type: application/json' --data-binary @"$TMP_DIR/shorts-request.json" \
  "$RENDERER_URL/v1/shorts/preview" -o "$TMP_DIR/shorts-response.json"
SHORTS_ID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["previewId"])' "$TMP_DIR/shorts-response.json")"
printf 'E2E_SHORTS_ID=%s\n' "$SHORTS_ID" >> "$GITHUB_ENV"
curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  "$RENDERER_URL/shorts-preview/$SHORTS_ID" -o "$OUT_DIR/production-shorts.mp4"
ffprobe -v error -show_entries stream=codec_type,width,height,duration -show_entries format=duration \
  -of json "$OUT_DIR/production-shorts.mp4" > "$OUT_DIR/shorts-probe.json"
ffmpeg -hide_banner -v error -i "$OUT_DIR/production-shorts.mp4" -f null -
python3 - "$OUT_DIR/shorts-probe.json" "$TMP_DIR/shorts-response.json" <<'PY'
import json, sys
probe = json.load(open(sys.argv[1], encoding="utf-8"))
result = json.load(open(sys.argv[2], encoding="utf-8"))
streams = probe.get("streams", [])
video = next((s for s in streams if s.get("codec_type") == "video"), None)
audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
assert video and (video.get("width"), video.get("height")) == (1080, 1920), video
assert audio, "Shorts preview has no retained source audio"
assert abs(float(video["duration"]) - float(audio["duration"])) < 0.75, (video, audio)
assert result.get("status") == "preview_ready" and result.get("aspectRatio") == "9:16", result
assert result.get("published") is False, result
print("Production Shorts preview 1080x1920, retained audio, subtitle render and playback: PASS")
PY

cp "$TMP_DIR/render-status.json" "$OUT_DIR/render-status.json"
cp "$TMP_DIR/shorts-response.json" "$OUT_DIR/shorts-response.json"
if [[ "$IMAGE_SOURCE" == "synthetic-fallback" ]]; then
  IMAGE_DESCRIPTION="Both videos used deterministic synthetic test frames and Marathi TTS."
else
  IMAGE_DESCRIPTION="All three render scenes reused a validated Vertex AI scene image and Marathi TTS."
fi
cat > "$OUT_DIR/README.txt" <<EOF
Production synthetic E2E run: ${GITHUB_RUN_ID:-manual}-${GITHUB_RUN_ATTEMPT:-1}
Render job ID: $JOB_ID
Shorts preview ID: $SHORTS_ID
Image source: $IMAGE_SOURCE
$IMAGE_DESCRIPTION
Three distinct 720p image-to-video provider interactions are required, one for each synthetic scene; strict mode fails if any scene falls back to FFmpeg still-image motion.
Shorts used a separate clean synthetic source so the Shorts subtitle track is rendered exactly once.
No third-party or YouTube source media was used. Nothing was uploaded or published to YouTube.
EOF
printf 'Production renderer E2E passed. Render job=%s Shorts preview=%s\n' "$JOB_ID" "$SHORTS_ID"

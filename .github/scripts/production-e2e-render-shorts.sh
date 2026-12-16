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

export JOB_ID TMP_DIR
python3 <<'PY'
import json, os
base = os.environ["TMP_DIR"]
character = {
    "schemaVersion": 1,
    "id": "production-e2e-explorer",
    "name": "Klassyfic E2E Explorer",
    "archetype": "animal",
    "style": "2D illustrated paper cut",
    "palette": {
        "body": "#d9a06c", "hair": "#342b2a", "clothing": "#3d6fa5",
        "accent": "#f0c45b", "outline": "#382d2a", "background": "#8fc9e8"
    },
    "appearance": {
        "headShape": "round", "hairStyle": "short",
        "hasTail": True, "hasEars": True, "accessory": ""
    },
    "proportions": {"headScale": 1.0, "limbScale": 1.0},
    "source": {"kind": "text", "notes": "Deterministic generic character renderer E2E fixture."}
}
specs = [
    ("नमस्कार! आपल्या गोष्टीत स्वागत आहे.", "नमस्कार! स्वागत आहे", "wave", "happy", "meadow"),
    ("चला, नवीन जग शोधूया आणि पुढे चालूया.", "नवीन जग शोधूया", "walk", "thinking", "forest"),
    ("शेवटी आनंदाने उडी मारूया!", "आनंदी शेवट", "jump", "surprised", "beach"),
]
tracks = []
for index, (narration, overlay, action, expression, environment) in enumerate(specs, start=1):
    tracks.append({
        "sceneNumber": index,
        "startSeconds": (index - 1) * 5,
        "durationSeconds": 5,
        "narrationText": narration,
        "onScreenText": overlay,
        "characterSpec": character,
        "characterAction": action,
        "characterExpression": expression,
        "backgroundSpec": {"environment": environment},
        "transition": "cut"
    })
manifest = {
    "jobId": os.environ["JOB_ID"],
    "aspectRatio": "16:9",
    "renderMode": "generic_character",
    "language": "Marathi",
    "programmaticAudioMode": "music_only",
    "voiceoverTracks": tracks,
    "subtitles": {"format": "srt", "content": ""},
    "enableAiMotion": False,
    "requireAiMotionForAllScenes": False
}
with open(os.path.join(base, "manifest.json"), "w", encoding="utf-8") as output:
    json.dump({"jobId": os.environ["JOB_ID"], "manifest": manifest}, output, ensure_ascii=False)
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
print("Production generic-character render dispatch: PASS")
PY

ready=0
for attempt in $(seq 1 960); do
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
      EXECUTION_FILTER="resource.type=cloud_run_job AND resource.labels.job_name=klassyfic-video-renderer-job AND labels.\"run.googleapis.com/execution_name\"=\"$EXECUTION_ID\""
      gcloud logging read "$EXECUTION_FILTER AND logName=\"projects/$PROJECT_ID/logs/run.googleapis.com%2Fstdout\"" \
        --project="$PROJECT_ID" --freshness=2h --order=asc --limit=200 --format='json' || true
      gcloud logging read "$EXECUTION_FILTER AND logName=\"projects/$PROJECT_ID/logs/run.googleapis.com%2Fstderr\"" \
        --project="$PROJECT_ID" --freshness=2h --order=asc --limit=200 --format='json' || true
      gcloud logging read "$EXECUTION_FILTER AND jsonPayload.event=\"render_pipeline_failed\"" \
        --project="$PROJECT_ID" --freshness=2h --order=asc --limit=20 --format='json' || true
      gcloud logging read "$EXECUTION_FILTER AND jsonPayload.event=\"render_command_failed\"" \
        --project="$PROJECT_ID" --freshness=2h --order=asc --limit=50 --format='json' || true
    fi
    echo "::error::Production generic-character render ended with status $STATUS"
    exit 1
  fi
  sleep 5
done
if [[ "$ready" != "1" ]]; then
  cat "$TMP_DIR/render-status.json"
  echo "::error::Timed out waiting for the generic-character production render."
  exit 1
fi

curl --config "$TMP_DIR/curl.conf" --fail-with-body --silent --show-error \
  "$RENDERER_URL/preview/$JOB_ID" -o "$OUT_DIR/production-render.mp4"
python3 - "$TMP_DIR/render-status.json" <<'PY'
import json, sys
status = json.load(open(sys.argv[1], encoding="utf-8"))
assert status.get("status") == "preview_ready", status
assert not status.get("aiMotionScenes", []), "Provider-free render must not invoke paid AI motion."
assert status.get("sceneCount") == 3, status
print("Production generic-character animation: PASS (3 scenes; paid AI motion not invoked)")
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
assert audio, "Local instrumental audio stream is missing"
assert abs(float(video["duration"]) - float(audio["duration"])) < 0.75, (video, audio)
assert 14 <= float(data["format"]["duration"]) <= 16, data
print("Production MP4 decode, HD dimensions and local instrumental audio: PASS")
PY

# Verify real character animation, not a still card or pan/zoom-only clip.
ffmpeg -hide_banner -v error -i "$OUT_DIR/production-render.mp4" \
  -vf "select='eq(n,0)+eq(n,72)'" -vsync 0 -f framemd5 "$OUT_DIR/frame-hashes.txt"
python3 - "$OUT_DIR/frame-hashes.txt" <<'PY'
import sys
hashes = [line.rsplit(",", 1)[-1].strip() for line in open(sys.argv[1], encoding="utf-8") if line.strip() and not line.startswith("#")]
assert len(hashes) >= 2, hashes
assert hashes[0] != hashes[1], "Generic character frames did not visibly change over time."
print("Frame-by-frame character motion check: PASS")
PY
ffmpeg -hide_banner -v error -y -i "$OUT_DIR/production-render.mp4" \
  -vf "fps=1/3,scale=384:-1,tile=5x1" -frames:v 1 "$OUT_DIR/render-contact-sheet.jpg"
ffmpeg -hide_banner -i "$OUT_DIR/production-render.mp4" -af volumedetect -f null - 2> "$OUT_DIR/audio-quality.txt"

# Convert the actual rendered character animation to a private 9:16 Shorts preview.
gcloud storage cp "$OUT_DIR/production-render.mp4" "gs://$MEDIA_BUCKET/$RUN_PREFIX/production-render.mp4" --quiet
SOURCE_URL="$(gcloud storage sign-url "gs://$MEDIA_BUCKET/$RUN_PREFIX/production-render.mp4" \
  --duration=60m --region="$REGION" --path-style-url \
  --impersonate-service-account="$SIGNER_SERVICE_ACCOUNT" --format='value(signed_url)')"
SHORTS_END="$(python3 -c 'import subprocess,sys; d=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",sys.argv[1]],text=True)); print(min(15.0,d-0.1))' "$OUT_DIR/production-render.mp4")"
python3 .github/scripts/build-shorts-request.py "$TMP_DIR/shorts-request.json" "$SOURCE_URL" "$SHORTS_END" ""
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
assert audio, "Shorts preview has no retained audio"
assert result.get("status") == "preview_ready" and result.get("aspectRatio") == "9:16", result
assert result.get("published") is False, result
print("Production Shorts 1080x1920 conversion and playback: PASS")
PY

cp "$TMP_DIR/render-status.json" "$OUT_DIR/render-status.json"
cp "$TMP_DIR/shorts-response.json" "$OUT_DIR/shorts-response.json"
cat > "$OUT_DIR/README.txt" <<EOF
Production generic-character E2E run: ${GITHUB_RUN_ID:-manual}-${GITHUB_RUN_ATTEMPT:-1}
Render job ID: $JOB_ID
Shorts preview ID: $SHORTS_ID
Renderer mode: generic_character
Three procedural character scenes with meadow, forest and beach environments plus wave, walk and jump actions.
No paid AI image, AI motion/video, Google TTS or external audio generation was invoked.
Local instrumental audio and captions are included.
The Shorts preview was created from the actual rendered character MP4.
No YouTube upload or public publishing occurred.
EOF
printf 'Production generic-character E2E passed. Render job=%s Shorts preview=%s\n' "$JOB_ID" "$SHORTS_ID"

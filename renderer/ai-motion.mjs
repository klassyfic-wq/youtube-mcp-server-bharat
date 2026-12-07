const MODEL = "gemini-omni-1.2-flash";
const API = "https://aiplatform.googleapis.com/v1beta1";
export const AI_MOTION_MAX_WAIT_MS = 25 * 60 * 1000;
export const AI_MOTION_REQUEST_TIMEOUT_MS = 10 * 60 * 1000;
export const AI_MOTION_POLL_TIMEOUT_MS = 60 * 1000;
export const AI_MOTION_SCENE_WAIT_MS = 12 * 60 * 1000;

export function resolveAiMotionPolicy({ enabled, bucket, manifest, sceneCount, maxScenes = 3 }) {
  if (!Number.isInteger(maxScenes) || maxScenes < 1 || maxScenes > 5) throw new Error("AI motion max scenes must be an integer between 1 and 5.");
  if (!Number.isInteger(sceneCount) || sceneCount < 1) throw new Error("AI motion policy requires at least one scene.");
  const strict = manifest?.requireAiMotionForAllScenes === true;
  const requested = manifest?.enableAiMotion === true || strict;
  if (strict && (!enabled || !bucket || manifest?.enableAiMotion !== true)) throw new Error("Strict AI motion requires enableAiMotion=true and an enabled private-bucket AI motion provider.");
  if (strict && sceneCount > maxScenes) throw new Error("Strict AI motion scene count exceeds the configured AI_MOTION_MAX_SCENES safety limit.");
  return { strict, enabled: Boolean(requested && enabled && bucket), maxScenes };
}

function safeGsUri(value, bucket, prefix) {
  const bucketPrefix = "gs://" + bucket + "/";
  if (typeof value !== "string" || !value.startsWith(bucketPrefix) || !value.startsWith(prefix)) throw new Error("AI video provider returned an output URI outside the configured private bucket prefix.");
  const objectName = value.slice(bucketPrefix.length);
  if (!objectName || objectName.split("/").some(part => !part || part === "." || part === "..")) throw new Error("AI video provider returned an invalid Cloud Storage object path.");
  return objectName;
}

export async function generateImageToVideo({ projectId, accessToken, inputImageUri, outputPrefix, bucket, prompt, aspectRatio = "16:9", durationSeconds = 8, maxWaitMs = AI_MOTION_MAX_WAIT_MS, fetchImpl = fetch, sleepImpl = ms => new Promise(resolve => setTimeout(resolve, ms)), now = () => Date.now() }) {
  if (!projectId || !accessToken || !bucket || !inputImageUri || !outputPrefix || !prompt?.trim()) throw new Error("AI motion generation is missing required configuration.");
  const bucketPrefix = "gs://" + bucket + "/";
  if (!inputImageUri.startsWith(bucketPrefix) || !outputPrefix.startsWith(bucketPrefix)) throw new Error("AI motion input and output must use the configured private media bucket.");
  if (!["16:9", "9:16"].includes(aspectRatio)) throw new Error("Unsupported AI motion aspect ratio.");
  if (!Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 15) throw new Error("AI motion duration must be between 3 and 15 seconds.");
  if (!Number.isInteger(maxWaitMs) || maxWaitMs < 60_000 || maxWaitMs > AI_MOTION_MAX_WAIT_MS) throw new Error("AI motion wait budget must be between 1 and 25 minutes.");
  const deadline = now() + maxWaitMs;
  const endpoint = API + "/projects/" + encodeURIComponent(projectId) + "/locations/global/interactions";
  const response = await fetchImpl(endpoint, { method: "POST", headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, background: true, input: [{ type: "text", text: prompt }, { type: "image", uri: inputImageUri, mime_type: inputImageUri.endsWith(".jpg") || inputImageUri.endsWith(".jpeg") ? "image/jpeg" : "image/png" }], response_format: [{ type: "video", delivery: "uri", gcs_uri: outputPrefix, aspect_ratio: aspectRatio, resolution: "720p", duration: durationSeconds + "s" }], generation_config: { video_config: { task: "image_to_video" } } }), signal: AbortSignal.timeout(Math.min(AI_MOTION_REQUEST_TIMEOUT_MS, maxWaitMs)) });
  const started = await response.json().catch(() => ({}));
  if (!response.ok || typeof started.id !== "string" || !started.id) {
    const detail = typeof started.error?.message === "string" ? started.error.message.slice(0, 500) : "";
    throw new Error("Gemini image-to-video request failed: HTTP " + response.status + (detail ? " — " + detail : "."));
  }
  const pollUrl = endpoint + "/" + encodeURIComponent(started.id);
  let interaction = started;
  while (interaction.status !== "completed" && interaction.status !== "failed" && now() < deadline) {
    await sleepImpl(Math.min(5000, Math.max(1, deadline - now())));
    const poll = await fetchImpl(pollUrl, { headers: { authorization: "Bearer " + accessToken }, signal: AbortSignal.timeout(Math.min(AI_MOTION_POLL_TIMEOUT_MS, Math.max(1000, deadline - now()))) });
    interaction = await poll.json().catch(() => ({}));
    if (!poll.ok) {
      const detail = typeof interaction.error?.message === "string" ? interaction.error.message.slice(0, 500) : "";
      throw new Error("Gemini image-to-video polling failed: HTTP " + poll.status + (detail ? " — " + detail : "."));
    }
  }
  if (interaction.status !== "completed") {
    if (interaction.status === "failed") {
      const failure = interaction.error ?? interaction.last_error ?? {};
      const code = typeof failure.code === "number" || typeof failure.code === "string" ? " (code " + failure.code + ")" : "";
      const detail = typeof failure.message === "string" ? failure.message.slice(0, 500) : "";
      throw new Error("Gemini image-to-video generation failed" + code + (detail ? ": " + detail : "."));
    }
    throw new Error("Gemini image-to-video generation timed out within its configured per-scene wait budget.");
  }
  const video = interaction.steps?.flatMap(step => step.content ?? []).find(item => item.type === "video" && item.uri);
  if (!video?.uri) throw new Error("Gemini image-to-video completed without a Cloud Storage video URI.");
  const objectName = safeGsUri(video.uri, bucket, outputPrefix);
  return { interactionId: started.id, objectName, uri: video.uri, model: MODEL };
}

export function isAiMotionProviderUnavailable(error) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /HTTP (?:403|429|5\\d\\d)|PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|eligible paid|quota|temporarily unavailable|service unavailable/i.test(message);
}

export function imageToVideoPrompt(track) {
  const source = [track.motionPrompt, track.visualRequest?.prompt, track.visualPrompt].find(value => typeof value === "string" && value.trim());
  return [source || "A cinematic scene with natural, realistic movement.", "Animate the existing image as the exact first frame. Preserve the subject identity, composition, wardrobe, colors, and scene continuity. Add subtle physically plausible subject motion and gentle cinematic camera movement. Do not add text, letters, numbers, captions, logos, watermarks, or new objects. No scene cuts. Silent visual only; narration and requested-language subtitles are added separately."].join(" ");
}

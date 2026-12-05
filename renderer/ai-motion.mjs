const MODEL = "gemini-omni-1.2-flash";
const API = "https://aiplatform.googleapis.com/v1beta1";
export const AI_MOTION_MAX_WAIT_MS = 25 * 60 * 1000;
export const AI_MOTION_REQUEST_TIMEOUT_MS = 10 * 60 * 1000;
export const AI_MOTION_POLL_TIMEOUT_MS = 60 * 1000;

function safeGsUri(value, bucket, prefix) {
  const bucketPrefix = "gs://" + bucket + "/";
  if (typeof value !== "string" || !value.startsWith(bucketPrefix) || !value.startsWith(prefix)) throw new Error("AI video provider returned an output URI outside the configured private bucket prefix.");
  const objectName = value.slice(bucketPrefix.length);
  if (!objectName || objectName.split("/").some(part => !part || part === "." || part === "..")) throw new Error("AI video provider returned an invalid Cloud Storage object path.");
  return objectName;
}

export async function generateImageToVideo({ projectId, accessToken, inputImageUri, outputPrefix, bucket, prompt, aspectRatio = "16:9", durationSeconds = 8, fetchImpl = fetch, sleepImpl = ms => new Promise(resolve => setTimeout(resolve, ms)), now = () => Date.now() }) {
  if (!projectId || !accessToken || !bucket || !inputImageUri || !outputPrefix || !prompt?.trim()) throw new Error("AI motion generation is missing required configuration.");
  const bucketPrefix = "gs://" + bucket + "/";
  if (!inputImageUri.startsWith(bucketPrefix) || !outputPrefix.startsWith(bucketPrefix)) throw new Error("AI motion input and output must use the configured private media bucket.");
  if (!["16:9", "9:16"].includes(aspectRatio)) throw new Error("Unsupported AI motion aspect ratio.");
  if (!Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 15) throw new Error("AI motion duration must be between 3 and 15 seconds.");
  const endpoint = API + "/projects/" + encodeURIComponent(projectId) + "/locations/global/interactions";
  const response = await fetchImpl(endpoint, { method: "POST", headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, background: true, input: [{ type: "text", text: prompt }, { type: "image", uri: inputImageUri, mime_type: inputImageUri.endsWith(".jpg") || inputImageUri.endsWith(".jpeg") ? "image/jpeg" : "image/png" }], response_format: [{ type: "video", delivery: "uri", gcs_uri: outputPrefix, aspect_ratio: aspectRatio, resolution: "720p", duration: durationSeconds + "s" }], generation_config: { video_config: { task: "image_to_video" } } }), signal: AbortSignal.timeout(AI_MOTION_REQUEST_TIMEOUT_MS) });
  const started = await response.json().catch(() => ({}));
  if (!response.ok || typeof started.id !== "string" || !started.id) {
    const detail = typeof started.error?.message === "string" ? started.error.message.slice(0, 500) : "";
    throw new Error("Gemini image-to-video request failed: HTTP " + response.status + (detail ? " — " + detail : "."));
  }
  const pollUrl = endpoint + "/" + encodeURIComponent(started.id);
  const deadline = now() + AI_MOTION_MAX_WAIT_MS;
  let interaction = started;
  while (interaction.status !== "completed" && interaction.status !== "failed" && now() < deadline) {
    await sleepImpl(5000);
    const poll = await fetchImpl(pollUrl, { headers: { authorization: "Bearer " + accessToken }, signal: AbortSignal.timeout(AI_MOTION_POLL_TIMEOUT_MS) });
    interaction = await poll.json().catch(() => ({}));
    if (!poll.ok) {
      const detail = typeof interaction.error?.message === "string" ? interaction.error.message.slice(0, 500) : "";
      throw new Error("Gemini image-to-video polling failed: HTTP " + poll.status + (detail ? " — " + detail : "."));
    }
  }
  if (interaction.status !== "completed") throw new Error(interaction.status === "failed" ? "Gemini image-to-video generation failed." : "Gemini image-to-video generation timed out after 25 minutes.");
  const video = interaction.steps?.flatMap(step => step.content ?? []).find(item => item.type === "video" && item.uri);
  if (!video?.uri) throw new Error("Gemini image-to-video completed without a Cloud Storage video URI.");
  const objectName = safeGsUri(video.uri, bucket, outputPrefix);
  return { interactionId: started.id, objectName, uri: video.uri, model: MODEL };
}

export function imageToVideoPrompt(track) {
  const source = [track.motionPrompt, track.visualRequest?.prompt, track.visualPrompt].find(value => typeof value === "string" && value.trim());
  return [source || "A cinematic scene with natural, realistic movement.", "Animate the existing image as the exact first frame. Preserve the subject identity, composition, wardrobe, colors, and scene continuity. Add subtle physically plausible subject motion and gentle cinematic camera movement. Do not add text, letters, numbers, captions, logos, watermarks, or new objects. No scene cuts. Silent visual only; narration and requested-language subtitles are added separately."].join(" ");
}

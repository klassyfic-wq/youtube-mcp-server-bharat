import test from "node:test";
import assert from "node:assert/strict";
import { generateImageToVideo, imageToVideoPrompt, AI_MOTION_MAX_WAIT_MS, AI_MOTION_REQUEST_TIMEOUT_MS, AI_MOTION_POLL_TIMEOUT_MS } from "./ai-motion.mjs";

test("allows Gemini Omni video generation to run longer than its documented one-minute latency", () => {
  assert.ok(AI_MOTION_REQUEST_TIMEOUT_MS >= 10 * 60 * 1000);
  assert.ok(AI_MOTION_POLL_TIMEOUT_MS >= 60 * 1000);
  assert.ok(AI_MOTION_MAX_WAIT_MS >= 25 * 60 * 1000);
});

test("generates one bounded 720p image-to-video scene and validates the private output URI", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (calls.length === 1) return new Response(JSON.stringify({ id: "interaction-1", status: "in_progress" }), { status: 200 });
    return new Response(JSON.stringify({ id: "interaction-1", status: "completed", steps: [{ content: [{ type: "video", uri: "gs://media-bucket/job-1/ai-motion/output/scene.mp4" }] }] }), { status: 200 });
  };
  const result = await generateImageToVideo({
    projectId: "project-1", accessToken: "token", bucket: "media-bucket",
    inputImageUri: "gs://media-bucket/job-1/ai-motion/input.png",
    outputPrefix: "gs://media-bucket/job-1/ai-motion/output/",
    prompt: "Animate a kite naturally.", aspectRatio: "16:9", durationSeconds: 8,
    fetchImpl, sleepImpl: async () => {}, now: () => 0
  });
  assert.equal(result.objectName, "job-1/ai-motion/output/scene.mp4");
  assert.equal(result.model, "gemini-omni-1.2-flash");
  assert.equal(calls.length, 2);
  const request = JSON.parse(calls[0].options.body);
  assert.equal(request.response_format[0].resolution, "720p");
  assert.equal(request.response_format[0].duration, "8s");
  assert.equal(request.generation_config.video_config.task, "image_to_video");
  assert.equal(request.background, true);
});

test("rejects video outputs outside the renderer private bucket prefix", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return calls === 1
      ? new Response(JSON.stringify({ id: "interaction-2", status: "in_progress" }), { status: 200 })
      : new Response(JSON.stringify({ status: "completed", steps: [{ content: [{ type: "video", uri: "gs://other-bucket/escape.mp4" }] }] }), { status: 200 });
  };
  await assert.rejects(() => generateImageToVideo({
    projectId: "project-1", accessToken: "token", bucket: "media-bucket",
    inputImageUri: "gs://media-bucket/job-1/input.png", outputPrefix: "gs://media-bucket/job-1/output/",
    prompt: "Animate.", durationSeconds: 4, fetchImpl, sleepImpl: async () => {}, now: () => 0
  }), /outside the configured private bucket prefix/);
});

test("builds a text-free motion prompt from scene context", () => {
  const prompt = imageToVideoPrompt({ visualRequest: { prompt: "A kite over a green field." } });
  assert.match(prompt, /kite over a green field/);
  assert.match(prompt, /Do not add text/);
  assert.match(prompt, /Silent visual only/);
});

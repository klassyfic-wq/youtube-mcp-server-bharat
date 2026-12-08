import test from "node:test";
import assert from "node:assert/strict";
import { generateImageToVideo, imageToVideoPrompt, isAiMotionProviderUnavailable, resolveAiMotionPolicy, AI_MOTION_MAX_WAIT_MS, AI_MOTION_REQUEST_TIMEOUT_MS, AI_MOTION_POLL_TIMEOUT_MS, AI_MOTION_SCENE_WAIT_MS } from "./ai-motion.mjs";

test("uses bounded timeouts suitable for long-running Gemini Omni interactions", () => {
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


test("strict AI motion requires provider configuration and explicit opt-in",()=>{const manifest={enableAiMotion:true,requireAiMotionForAllScenes:true};assert.throws(()=>resolveAiMotionPolicy({enabled:false,bucket:"private",manifest,sceneCount:3}),/requires enableAiMotion=true and an enabled private-bucket/);assert.throws(()=>resolveAiMotionPolicy({enabled:true,bucket:"",manifest,sceneCount:3}),/requires enableAiMotion=true and an enabled private-bucket/);assert.throws(()=>resolveAiMotionPolicy({enabled:true,bucket:"private",manifest:{requireAiMotionForAllScenes:true},sceneCount:3}),/requires enableAiMotion=true/);});

test("strict AI motion supports five scenes and rejects counts over the configured cap",()=>{const manifest={enableAiMotion:true,requireAiMotionForAllScenes:true};assert.deepEqual(resolveAiMotionPolicy({enabled:true,bucket:"private",manifest,sceneCount:3,maxScenes:5}),{strict:true,enabled:true,maxScenes:5});assert.deepEqual(resolveAiMotionPolicy({enabled:true,bucket:"private",manifest,sceneCount:5,maxScenes:5}),{strict:true,enabled:true,maxScenes:5});assert.throws(()=>resolveAiMotionPolicy({enabled:true,bucket:"private",manifest,sceneCount:6,maxScenes:5}),/exceeds the configured/);assert.throws(()=>resolveAiMotionPolicy({enabled:true,bucket:"private",manifest,sceneCount:3,maxScenes:6}),/between 1 and 5/);});

test("optional AI motion remains bounded and retains fallback behavior",()=>{assert.deepEqual(resolveAiMotionPolicy({enabled:true,bucket:"private",manifest:{enableAiMotion:true},sceneCount:5,maxScenes:3}),{strict:false,enabled:true,maxScenes:3});assert.equal(resolveAiMotionPolicy({enabled:false,bucket:"private",manifest:{enableAiMotion:true},sceneCount:2,maxScenes:3}).enabled,false);});

test("per-scene timeout budget bounds a three-scene production render",()=>{assert.equal(AI_MOTION_SCENE_WAIT_MS,12*60*1000);assert.ok(AI_MOTION_SCENE_WAIT_MS*3<60*60*1000);});


test("rejects invalid per-scene wait budget before calling the video provider",async()=>{let calls=0;await assert.rejects(()=>generateImageToVideo({projectId:"p",accessToken:"t",bucket:"b",inputImageUri:"gs://b/in.png",outputPrefix:"gs://b/out/",prompt:"animate",durationSeconds:4,maxWaitMs:1000,fetchImpl:async()=>{calls++;return new Response("{}",{status:200});}}),/wait budget must be between 1 and 25 minutes/);assert.equal(calls,0);});


test("preserves actionable provider failure details for eligibility errors", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ id: "interaction-denied", status: "failed", error: { code: 403, message: "Access requires an eligible paid billing account in a supported region." } }), { status: 200 });
  await assert.rejects(() => generateImageToVideo({
    projectId: "project-1", accessToken: "token", bucket: "media-bucket",
    inputImageUri: "gs://media-bucket/job-1/input.png", outputPrefix: "gs://media-bucket/job-1/output/",
    prompt: "Animate.", durationSeconds: 4, fetchImpl, sleepImpl: async () => {}, now: () => 0
  }), /code 403.*eligible paid billing account/);
});

test("classifies provider eligibility and quota failures for optional fallback only", () => {
  assert.equal(isAiMotionProviderUnavailable(new Error("Gemini failed (code 403): PERMISSION_DENIED")), true);
  assert.equal(isAiMotionProviderUnavailable(new Error("HTTP 429 RESOURCE_EXHAUSTED")), true);
  assert.equal(isAiMotionProviderUnavailable(new Error("Gemini image-to-video generation timed out")), false);
  assert.equal(isAiMotionProviderUnavailable(new Error("AI motion input image is not a valid PNG/JPEG.")), false);
});

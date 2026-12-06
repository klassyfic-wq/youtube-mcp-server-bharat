import test from "node:test";
import assert from "node:assert/strict";
import { registerTopicVideoOrchestrator } from "../src/youtube-topic-video-orchestrator.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}
const plan = {
  script: {
    title: "A Sample Learning Video",
    hook: "Let's explore something new.",
    outline: ["First idea", "Second idea", "Third idea"],
    narration: "Welcome to this short learning video. We will explore three connected ideas with clear examples and a simple conclusion for everyone watching today.",
    description: "A short educational video.",
    tags: ["learning", "education"],
    factCheckNotes: [],
  },
  scenePlan: {
    totalDurationSeconds: 30,
    scenes: [
      { sceneNumber: 1, durationSeconds: 10, narration: "Welcome to this short learning video.", visualPrompt: "A bright classroom with a curious child exploring a colorful globe, cinematic light and clear composition.", onScreenText: "Welcome", transition: "cut" },
      { sceneNumber: 2, durationSeconds: 10, narration: "We will explore three connected ideas.", visualPrompt: "A close view of three colorful objects arranged on a wooden desk, warm cinematic lighting.", onScreenText: "Explore", transition: "dissolve" },
      { sceneNumber: 3, durationSeconds: 10, narration: "Let's finish with a simple conclusion for everyone.", visualPrompt: "A sunny outdoor scene with a child celebrating a small discovery, gentle camera perspective.", onScreenText: "Great work", transition: "fade" },
    ],
  },
};

test("one-call topic orchestration generates 3 scene assets and queues strict private AI-motion render", async () => {
  const server = fakeServer();
  const kv = new Map();
  const env = {
    OAUTH_KV: {
      async get(key) { return kv.get(key) ?? null; },
      async put(key, value) { kv.set(key, value); },
    },
    AI_FREE_API_URL: "https://ai.example/v1/chat/completions",
    AI_FREE_API_KEY: "free-key",
    AI_FREE_MODEL: "free-model",
    TTS_API_URL: "https://renderer.example/v1/audio/speech",
    TTS_API_KEY: "renderer-key",
    TTS_MODEL: "tts-model",
    TTS_VOICE: "en-US-Test",
    IMAGE_API_URL: "https://renderer.example/v1/images/generations",
    IMAGE_API_KEY: "image-key",
    IMAGE_MODEL: "image-model",
    RENDERER_API_URL: "https://renderer.example",
    RENDERER_API_KEY: "renderer-key",
    MEDIA_BASE_URL: "https://worker.example",
  };
  registerTopicVideoOrchestrator(server, { userId: "user-1" }, env);
  const originalFetch = globalThis.fetch;
  const calls = { ai: 0, images: 0, tts: 0, render: 0, youtube: 0 };
  const png = btoa(String.fromCharCode(137,80,78,71,13,10,26,10,1,2,3));
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === "ai.example") {
      calls.ai++;
      return Response.json({ choices: [{ message: { content: JSON.stringify(plan) } }] });
    }
    if (url.pathname === "/v1/images/generations") {
      calls.images++;
      return Response.json({ data: [{ b64_json: png }] });
    }
    if (url.pathname === "/v1/audio/speech") {
      calls.tts++;
      return new Response(new Uint8Array([73,68,51,1,2,3]), { headers: { "content-type": "audio/mpeg" } });
    }
    if (url.pathname === "/render") {
      calls.render++;
      const body = JSON.parse(init.body);
      assert.equal(body.manifest.requireAiMotionForAllScenes, true);
      assert.equal(body.manifest.enableAiMotion, true);
      assert.equal(body.manifest.voiceoverTracks.length, 3);
      assert.deepEqual(body.manifest.voiceoverTracks.map(x => x.sceneNumber), [1,2,3]);
      assert.ok(body.manifest.subtitles.content.includes("Welcome"));
      return Response.json({ jobId: body.jobId, executionMode: "cloud-run-jobs" }, { status: 202 });
    }
    if (url.hostname === "youtube.example") calls.youtube++;
    throw new Error("Unexpected fetch: " + url);
  };
  try {
    const handler = server.handlers.get("create_topic_video_private_preview");
    const input = {
      topic: "Learning about nature",
      title: "Nature for beginners",
      language: "English",
      voiceId: "en-US-Test",
      durationMinutes: 0.5,
      audience: "young learners",
      aspectRatio: "16:9",
      tone: "friendly and clear",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      confirmConfiguredProviderCharges: "I_APPROVE_CONFIGURED_IMAGE_TTS_AND_AI_MOTION_CHARGES",
    };
    const result = await handler(input);
    assert.equal(result.isError, undefined);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.status, "queued");
    assert.equal(payload.sceneCount, 3);
    assert.equal(calls.ai, 1);
    assert.equal(calls.images, 3);
    assert.equal(calls.tts, 3);
    assert.equal(calls.render, 1);
    assert.equal(calls.youtube, 0);
    const job = JSON.parse(kv.get("youtube:video-job:user-1:" + payload.jobId));
    assert.equal(job.stage, "render");
    assert.ok(job.artifacts.videoPreview);

    const repeated = await handler(input);
    const repeatedPayload = JSON.parse(repeated.content[0].text);
    assert.equal(repeatedPayload.status, "already_started");
    assert.equal(repeatedPayload.jobId, payload.jobId);
    assert.equal(calls.images, 3);
    assert.equal(calls.tts, 3);
    assert.equal(calls.render, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

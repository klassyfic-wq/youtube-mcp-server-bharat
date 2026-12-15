import test from "node:test";
import assert from "node:assert/strict";
import { registerTopicVideoOrchestrator } from "../src/youtube-topic-video-orchestrator.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}

test("topic orchestration queues free code-based Paper Cut animation without external media providers", async () => {
  const server = fakeServer();
  const kv = new Map();
  const env = {
    OAUTH_KV: {
      async get(key) { return kv.get(key) ?? null; },
      async put(key, value) { kv.set(key, value); },
    },
    RENDERER_API_URL: "https://renderer.example",
    RENDERER_API_KEY: "renderer-key",
    MEDIA_BASE_URL: "https://worker.example",
    // Deliberately configured to prove that the free path never calls these.
    AI_FREE_API_URL: "https://ai.example/v1/chat/completions",
    AI_FREE_API_KEY: "unused",
    IMAGE_API_URL: "https://renderer.example/v1/images/generations",
    IMAGE_API_KEY: "unused",
    TTS_API_URL: "https://renderer.example/v1/audio/speech",
    TTS_API_KEY: "unused",
    TTS_MODEL: "unused",
  };
  registerTopicVideoOrchestrator(server, { userId: "user-1" }, env);
  const originalFetch = globalThis.fetch;
  const calls = { render: 0, providers: 0, youtube: 0 };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === "renderer.example" && url.pathname === "/render") {
      calls.render++;
      const body = JSON.parse(init.body);
      const manifest = body.manifest;
      assert.equal(manifest.renderMode, "paper_cut");
      assert.equal(manifest.programmaticAudioMode, "music_only");
      assert.equal(manifest.enableAiMotion, undefined);
      assert.equal(manifest.requireAiMotionForAllScenes, undefined);
      assert.equal(manifest.voiceoverTracks.length, 3);
      assert.deepEqual(manifest.voiceoverTracks.map(x => x.paperCutAction), ["walk", "talk", "jump"]);
      assert.ok(manifest.voiceoverTracks.every(x => !x.imageUrl && !x.audioUrl));
      assert.ok(manifest.subtitles.content.includes("चला, आज पाहूया"));
      return Response.json({ jobId: body.jobId, executionMode: "cloud-run-jobs" }, { status: 202 });
    }
    if (url.hostname === "ai.example" || url.pathname.includes("/images/") || url.pathname.includes("/audio/")) calls.providers++;
    if (url.hostname === "youtube.example") calls.youtube++;
    throw new Error("Unexpected fetch: " + url);
  };
  try {
    const handler = server.handlers.get("create_topic_video_private_preview");
    const input = {
      topic: "बाल हनुमानाची छोटी गोष्ट",
      title: "बाल हनुमान",
      language: "Marathi",
      durationMinutes: 0.5,
      audience: "children",
      aspectRatio: "16:9",
      tone: "Paper Cut animation",
      characterName: "Mira",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };
    const result = await handler(input);
    assert.equal(result.isError, undefined);
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.status, "queued");
    assert.equal(payload.sceneCount, 3);
    assert.equal(payload.totalDurationSeconds, 30);
    assert.equal(payload.visualEngine, "code-based-paper-cut");
    assert.equal(payload.externalMediaProvidersCalled, false);
    assert.equal(calls.render, 1);
    assert.equal(calls.providers, 0);
    assert.equal(calls.youtube, 0);
    const job = JSON.parse(kv.get("youtube:video-job:user-1:" + payload.jobId));
    assert.equal(job.stage, "render");
    assert.ok(job.artifacts.videoPreview);
    const manifest = JSON.parse(kv.get("youtube:video-media-manifest:user-1:" + payload.jobId));
    assert.equal(manifest.renderMode, "paper_cut");
    assert.equal(manifest.voiceoverTracks.reduce((sum, scene) => sum + scene.durationSeconds, 0), 30);

    const repeated = await handler(input);
    const repeatedPayload = JSON.parse(repeated.content[0].text);
    assert.equal(repeatedPayload.status, "already_started");
    assert.equal(repeatedPayload.jobId, payload.jobId);
    assert.equal(calls.render, 1);
    assert.equal(calls.providers, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("free Paper Cut mode rejects durations beyond its current 90-second limit", async () => {
  const server = fakeServer();
  registerTopicVideoOrchestrator(server, { userId: "user-1" }, {
    OAUTH_KV: { async get() { return null; }, async put() {} },
    RENDERER_API_URL: "https://renderer.example",
    RENDERER_API_KEY: "renderer-key",
    MEDIA_BASE_URL: "https://worker.example",
  });
  const result = await server.handlers.get("create_topic_video_private_preview")({
    topic: "A story", title: "A story", language: "Marathi", durationMinutes: 2,
    audience: "children", aspectRatio: "16:9", tone: "Paper Cut",
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /9 to 90 seconds/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { getIndicParlerSpeechStatus, submitIndicParlerSpeech } from "./local-tts.mjs";

test("submits Indic Parler speech asynchronously and retrieves completed WAV audio", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.INDIC_TTS_API_URL;
  const originalKey = process.env.INDIC_TTS_API_KEY;
  process.env.INDIC_TTS_API_URL = "https://indic-tts.example.test";
  process.env.INDIC_TTS_API_KEY = "test-key";
  const audioBase64 = Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WAVE")]).toString("base64");
  let statusCalls = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("metadata.google.internal")) return new Response("header.payload.signature", { status: 200 });
    if (url.endsWith("/batch/synthesize")) return new Response(JSON.stringify({ job_id: "batch_test123" }), { status: 200 });
    if (url.endsWith("/batch/status/batch_test123")) {
      statusCalls++;
      return new Response(JSON.stringify({ status: "completed", audio_b64: audioBase64, latency_ms: 1234 }), { status: 200 });
    }
    throw new Error("Unexpected URL in local TTS test: " + url);
  };
  try {
    const queued = await submitIndicParlerSpeech({ text: "नमस्कार", language: "Marathi", style: "warm" });
    assert.equal(queued.batchId, "batch_test123");
    assert.equal(queued.status, "queued");
    const completed = await getIndicParlerSpeechStatus({ batchId: queued.batchId });
    assert.equal(completed.status, "completed");
    assert.equal(completed.mimeType, "audio/wav");
    assert.equal(completed.audioBase64, audioBase64);
    assert.equal(statusCalls, 1);
    await assert.rejects(() => getIndicParlerSpeechStatus({ batchId: "invalid" }), /Invalid Indic TTS batch ID/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.INDIC_TTS_API_URL; else process.env.INDIC_TTS_API_URL = originalUrl;
    if (originalKey === undefined) delete process.env.INDIC_TTS_API_KEY; else process.env.INDIC_TTS_API_KEY = originalKey;
  }
});


test("Indic TTS 403 includes bounded upstream response detail without exposing credentials", async () => {
  const oldFetch = globalThis.fetch;
  const oldUrl = process.env.INDIC_TTS_API_URL;
  const oldKey = process.env.INDIC_TTS_API_KEY;
  const calls = [];
  process.env.INDIC_TTS_API_URL = "https://klassyfic-indic-tts.example.run.app";
  process.env.INDIC_TTS_API_KEY = "test-secret-do-not-log";
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("metadata.google.internal")) {
      return new Response("header.payload.signature", { status: 200 });
    }
    return new Response("Invalid or missing API key", { status: 403 });
  };
  try {
    await assert.rejects(
      submitIndicParlerSpeech({ text: "नमस्कार", language: "Marathi" }),
      /HTTP 403; response: Invalid or missing API key/
    );
    assert.equal(calls.length, 2);
    assert.ok(typeof calls[1].options.headers.Authorization === "string" && calls[1].options.headers.Authorization.startsWith("Bearer "));
    assert.equal(calls[1].options.headers["X-API-Key"], "test-secret-do-not-log");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.INDIC_TTS_API_URL;
    else process.env.INDIC_TTS_API_URL = oldUrl;
    if (oldKey === undefined) delete process.env.INDIC_TTS_API_KEY;
    else process.env.INDIC_TTS_API_KEY = oldKey;
  }
});

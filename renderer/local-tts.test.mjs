import test from "node:test";
import assert from "node:assert/strict";
import { synthesizeLocalSpeech } from "./local-tts.mjs";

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
      synthesizeLocalSpeech({ text: "नमस्कार", language: "Marathi" }),
      /HTTP 403; response: Invalid or missing API key/
    );
    assert.equal(calls.length, 2);
    assert.match(calls[1].options.headers.Authorization, /^Bearer header\.payload\.signature$/);
    assert.equal(calls[1].options.headers["X-API-Key"], "test-secret-do-not-log");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.INDIC_TTS_API_URL;
    else process.env.INDIC_TTS_API_URL = oldUrl;
    if (oldKey === undefined) delete process.env.INDIC_TTS_API_KEY;
    else process.env.INDIC_TTS_API_KEY = oldKey;
  }
});

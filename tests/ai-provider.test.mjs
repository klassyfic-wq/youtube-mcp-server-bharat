import test from "node:test";
import assert from "node:assert/strict";
import { callAiProvider } from "../src/ai-provider.ts";

const messages = [
  { role: "system", content: "Return JSON." },
  { role: "user", content: "{\"ok\":true}" },
];
const jsonResponse = (status = 200, body = { choices: [{ message: { content: "{\"ok\":true}" } }] }) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("uses the free provider first and reports zero provider cost", async () => {
  const originalFetch = globalThis.fetch;
  let called = "";
  globalThis.fetch = async (url) => {
    called = String(url);
    return jsonResponse();
  };
  try {
    const result = await callAiProvider({
      AI_FREE_API_URL: "https://free.example/v1/chat/completions",
      AI_FREE_API_KEY: "free-key",
      AI_FREE_MODEL: "free-model",
      AI_PAID_API_URL: "https://paid.example/v1/chat/completions",
      AI_PAID_API_KEY: "paid-key",
      AI_PAID_MODEL: "paid-model",
      AI_PAID_FALLBACK_ENABLED: "true",
      AI_PAID_INPUT_USD_PER_1M: "1",
      AI_PAID_OUTPUT_USD_PER_1M: "2",
      AI_PAID_MAX_REQUEST_USD: "1",
    }, messages, { temperature: 0.2, maxOutputTokens: 100 });
    assert.equal(result.provider, "free");
    assert.equal(result.estimatedMaxCostUsd, null);
    assert.equal(called, "https://free.example/v1/chat/completions");
    assert.deepEqual(result.value, { ok: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("does not call paid provider when free provider fails and fallback is disabled", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return jsonResponse(503);
  };
  try {
    await assert.rejects(() => callAiProvider({
      AI_FREE_API_URL: "https://free.example/chat",
      AI_FREE_API_KEY: "free-key",
      AI_FREE_MODEL: "free-model",
      AI_PAID_API_URL: "https://paid.example/chat",
      AI_PAID_API_KEY: "paid-key",
      AI_PAID_MODEL: "paid-model",
      AI_PAID_FALLBACK_ENABLED: "false",
    }, messages, { temperature: 0.2 }), /HTTP 503/);
    assert.deepEqual(calls, ["https://free.example/chat"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uses paid fallback only with explicit opt-in and a configured cost ceiling", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return calls.length === 1 ? jsonResponse(503) : jsonResponse();
  };
  try {
    const result = await callAiProvider({
      AI_FREE_API_URL: "https://free.example/chat",
      AI_FREE_API_KEY: "free-key",
      AI_FREE_MODEL: "free-model",
      AI_PAID_API_URL: "https://paid.example/chat",
      AI_PAID_API_KEY: "paid-key",
      AI_PAID_MODEL: "paid-model",
      AI_PAID_FALLBACK_ENABLED: "true",
      AI_PAID_INPUT_USD_PER_1M: "1",
      AI_PAID_OUTPUT_USD_PER_1M: "2",
      AI_PAID_MAX_REQUEST_USD: "1",
    }, messages, { temperature: 0.2, maxOutputTokens: 100 });
    assert.equal(result.provider, "paid");
    assert.ok(result.estimatedMaxCostUsd > 0);
    assert.deepEqual(calls, ["https://free.example/chat", "https://paid.example/chat"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("blocks paid fallback when estimated worst-case cost exceeds the hard cap", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return jsonResponse(503);
  };
  try {
    await assert.rejects(() => callAiProvider({
      AI_FREE_API_URL: "https://free.example/chat",
      AI_FREE_API_KEY: "free-key",
      AI_FREE_MODEL: "free-model",
      AI_PAID_API_URL: "https://paid.example/chat",
      AI_PAID_API_KEY: "paid-key",
      AI_PAID_MODEL: "paid-model",
      AI_PAID_FALLBACK_ENABLED: "true",
      AI_PAID_INPUT_USD_PER_1M: "100",
      AI_PAID_OUTPUT_USD_PER_1M: "100",
      AI_PAID_MAX_REQUEST_USD: "0.000001",
    }, messages, { temperature: 0.2, maxOutputTokens: 1000 }), /exceeds the configured/);
    assert.deepEqual(calls, ["https://free.example/chat"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fails closed when no free provider is configured and paid fallback is not enabled", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return jsonResponse(); };
  try {
    await assert.rejects(() => callAiProvider({
      AI_PAID_API_URL: "https://paid.example/chat",
      AI_PAID_API_KEY: "paid-key",
      AI_PAID_MODEL: "paid-model",
    }, messages, { temperature: 0.2 }));
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("free-only multimodal requests never fall back to a configured paid provider", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    const body = JSON.parse(init.body);
    assert.ok(Array.isArray(body.messages[1].content));
    assert.equal(body.messages[1].content[1].type, "image_url");
    return jsonResponse(503);
  };
  try {
    await assert.rejects(() => callAiProvider({
      AI_FREE_API_URL: "https://free.example/chat",
      AI_FREE_API_KEY: "free-key",
      AI_FREE_MODEL: "vision-model",
      AI_PAID_API_URL: "https://paid.example/chat",
      AI_PAID_API_KEY: "paid-key",
      AI_PAID_MODEL: "paid-model",
      AI_PAID_FALLBACK_ENABLED: "true",
      AI_PAID_INPUT_USD_PER_1M: "1",
      AI_PAID_OUTPUT_USD_PER_1M: "1",
      AI_PAID_MAX_REQUEST_USD: "1",
    }, [
      { role: "system", content: "Return JSON." },
      { role: "user", content: [{ type: "text", text: "Describe the reference." }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA", detail: "high" } } ] },
    ], { temperature: 0.2, allowPaidFallback: false }), /HTTP 503/);
    assert.deepEqual(calls, ["https://free.example/chat"]);
  } finally { globalThis.fetch = originalFetch; }
});

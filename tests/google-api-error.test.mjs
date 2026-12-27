import test from "node:test";
import assert from "node:assert/strict";
import { logGoogleApiError, sanitizeGoogleErrorMessage } from "../src/google-api-error.ts";

async function captureLog(response, operation = "upload_session_create") {
  const original = console.error;
  const entries = [];
  console.error = (...args) => entries.push(args.join(" "));
  try {
    await logGoogleApiError(operation, response);
  } finally {
    console.error = original;
  }
  assert.equal(entries.length, 1);
  return JSON.parse(entries[0]);
}

for (const reason of ["insufficientPermissions", "quotaExceeded", "youtubeSignupRequired"]) {
  test(`logs allow-listed Google reason: ${reason}`, async () => {
    const response = new Response(JSON.stringify({
      error: { code: 403, message: "The request is not authorized for this operation.", errors: [{ reason, domain: "youtube.quota" }] },
    }), { status: 403 });
    const entry = await captureLog(response);
    assert.equal(entry.status, 403);
    assert.equal(entry.code, 403);
    assert.equal(entry.errors[0].reason, reason);
    assert.equal(entry.errors[0].domain, "youtube.quota");
    assert.equal(await response.text().then((text) => text.length > 0), true);
  });
}

test("malformed Google error JSON is marked malformed", async () => {
  const entry = await captureLog(new Response("not-json", { status: 403 }));
  assert.equal(entry.body, "malformed");
  assert.equal(entry.message, undefined);
});

test("empty Google error body is marked empty", async () => {
  const entry = await captureLog(new Response("", { status: 403 }));
  assert.equal(entry.body, "empty");
});

test("unreadable response clone is handled without throwing", async () => {
  const response = { status: 403, clone() { throw new Error("locked"); } };
  const entry = await captureLog(response);
  assert.equal(entry.body, "unreadable");
});

test("message sanitizer preserves useful text and redacts sensitive values", () => {
  const message = sanitizeGoogleErrorMessage("Permission denied for user@example.com; token Bearer abc123; see https://example.com/private");
  assert.match(message, /Permission denied/);
  assert.doesNotMatch(message, /user@example.com|abc123|https:\/\//);
  assert.match(message, /\[email\]|\[redacted\]|\[url\]/);
});

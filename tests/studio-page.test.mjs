import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { renderStudioPage } from "../src/studio-page.ts";

test("Studio page serves a no-store HTML brief preview on GET", async () => {
  const response = renderStudioPage(new Request("https://example.test/studio"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/html; charset=utf-8/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
  assert.match(response.headers.get("content-security-policy") ?? "", /connect-src 'self'/);
  const html = await response.text();
  assert.match(html, /Klassyfic Studio/);
  assert.match(html, /Preview video brief/);
  assert.match(html, /Your complete script \/ instructions/);
  assert.match(html, /reference-image/);
  assert.match(html, /creative-instructions/);
  assert.match(html, /maximum 5 MiB/);
  assert.match(html, /research:true/);
  assert.match(html, /referenceImageDataUrl/);
  assert.match(html, /Connect Google \/ YouTube/);
  assert.match(html, /code_challenge_method/);
  assert.match(html, /studio_oauth_verifier/);
  assert.match(html, /token_endpoint_auth_method/);
  assert.match(html, /2D Illustrated/);
  assert.match(html, /configured AI endpoint/);
  assert.match(html, /Local instrumental audio · no TTS/);
  assert.match(html, /Generate private animated video/);
  assert.doesNotMatch(html, /I approve the configured AI script, image, voice and AI-motion provider charges/);
  assert.match(html, /Refresh render status/);
  assert.match(html, /create_topic_video_private_preview/);
  assert.match(html, /get_video_render_status/);
  assert.match(html, /create_video_preview_link/);
  assert.match(html, /Mcp-Session-Id/);
  assert.match(html, /mcpInitialized/);
  assert.doesNotMatch(html, /localStorage/);
  const script = html.split("<script>")[1]?.split("</script>")[0];
  assert.ok(script, "Studio script exists");
  assert.doesNotThrow(() => new vm.Script(script), "Studio browser script parses");
});

test("Studio page rejects non-GET methods", async () => {
  const response = renderStudioPage(new Request("https://example.test/studio", { method: "POST" }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
  assert.equal(await response.text(), "Method not allowed");
});

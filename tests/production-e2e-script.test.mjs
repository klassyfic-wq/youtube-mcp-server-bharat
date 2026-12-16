import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const script = readFileSync(".github/scripts/production-e2e-render-shorts.sh", "utf8");

test("production E2E exercises generic character animation without paid TTS or image/video providers", () => {
  assert.match(script, /"renderMode": "generic_character"/);
  assert.match(script, /"programmaticAudioMode": "music_only"/);
  assert.match(script, /"backgroundSpec": \{"environment": environment\}/);
  assert.match(script, /"forest"/);
  assert.match(script, /"beach"/);
  assert.match(script, /"characterAction": action/);
  assert.match(script, /Frame-by-frame character motion check/);
  assert.doesNotMatch(script, /v1\/audio\/speech/);
  assert.doesNotMatch(script, /Chirp3|Vertex|gemini|Veo/i);
  assert.match(script, /production-render\.mp4/);
  assert.match(script, /build-shorts-request\.py.*""/);
});

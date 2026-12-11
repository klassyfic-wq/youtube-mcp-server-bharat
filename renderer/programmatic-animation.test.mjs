import test from "node:test";
import assert from "node:assert/strict";
import { buildProgrammaticAudioArgs, buildProgrammaticSceneFilter, buildProgrammaticVideoArgs, resolveProgrammaticTheme } from "./programmatic-animation.mjs";

test("programmatic themes are allowlisted and unknown themes use generic", () => {
  assert.equal(resolveProgrammaticTheme("baby-sunrise"), "baby-sunrise");
  assert.equal(resolveProgrammaticTheme("untrusted"), "generic");
});

test("programmatic scene filter creates bounded moving graphic layers and Marathi text overlay", () => {
  const filter = buildProgrammaticSceneFilter({ width: 1920, height: 1080, durationSeconds: 8, sceneNumber: 2, theme: "moon-clouds", textFile: "/tmp/title.txt" });
  assert.match(filter, /sin\(t\*/);
  assert.match(filter, /drawtext=/);
  assert.match(filter, /NotoSansDevanagari-Regular.ttf/);
});

test("programmatic audio creates a local synthesized soundtrack without a provider", () => {
  const args = buildProgrammaticAudioArgs({ durationSeconds: 40, outputPath: "/tmp/music.mp3" });
  assert.ok(args.includes("libmp3lame"));
  assert.ok(args.some(value => String(value).includes("aevalsrc=")));
  assert.throws(() => buildProgrammaticAudioArgs({ durationSeconds: 0, outputPath: "/tmp/music.mp3" }), /valid duration/);
});

test("programmatic scene command renders landscape or portrait with supplied soundtrack", () => {
  const args = buildProgrammaticVideoArgs({ width: 1080, height: 1920, durationSeconds: 8, theme: "flower-garden", sceneNumber: 3, audioPath: "/tmp/music.mp3", outputPath: "/tmp/scene.mp4" });
  assert.ok(args.some(value => String(value).includes("s=1080x1920")));
  assert.ok(args.includes("/tmp/music.mp3"));
  assert.ok(args.includes("/tmp/scene.mp4"));
  assert.ok(args.includes("slow"));
  assert.ok(args.includes("-crf"));
  assert.ok(args.includes("18"));
});

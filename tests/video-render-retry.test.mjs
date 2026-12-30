import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { canReviseVideoJob } from "../src/youtube-video-renderer-tools.ts";

test("only completed previews or confirmed failed renders can be revised", () => {
  assert.equal(canReviseVideoJob("review"), true);
  assert.equal(canReviseVideoJob("render", "failed"), true);
  assert.equal(canReviseVideoJob("render", "rendering"), false);
  assert.equal(canReviseVideoJob("render", "queued"), false);
  assert.equal(canReviseVideoJob("assets", "failed"), false);
  assert.equal(canReviseVideoJob("render"), false);
});

test("failed render retry confirms renderer failure before using the revision endpoint", async () => {
  const source = await readFile("src/youtube-video-renderer-tools.ts", "utf8");
  assert.match(source, /if\(job\.stage==="render"\)[\s\S]*?new URL\(\`\/jobs\/\$\{jobId\}\`,rendererBase\(env\)\)/);
  assert.match(source, /canReviseVideoJob\(job\.stage,rendererStatus\)/);
  assert.match(source, /Active and unverified jobs cannot be overwritten/);
  assert.match(source, /new URL\(\`\/preview\/\$\{jobId\}\`,endpoint\)/);
});

test("initial render persists provider-free render configuration without expiring grant URLs", async () => {
  const source = await readFile("src/youtube-video-renderer-tools.ts", "utf8");
  assert.match(source, /const persistedTracks=manifest\.voiceoverTracks\.map\(original=>/);
  assert.match(source, /if\(!renderedTrack\)return original/);
  assert.match(source, /const persistedManifest=\{/);
  assert.match(source, /voiceoverTracks:persistedTracks/);
  assert.match(source, /manifestKey\(userId,jobId\),JSON\.stringify\(persistedManifest\)/);
});

test("failed character retries preserve the selected engine and provider-free policy", async () => {
  const source = await readFile("src/youtube-video-renderer-tools.ts", "utf8");
  assert.match(source, /if\(scenePatch\.characterSpec\)\{manifest\.renderMode=manifest\.renderMode==="blender_3d"\?"blender_3d":"generic_character";manifest\.enableAiMotion=false;manifest\.requireAiMotionForAllScenes=false;\}/);
  assert.match(source, /programmaticAudioMode:z\.enum\(\["narration_with_music","music_only","silent"\]\)\.optional\(\)/);
  assert.match(source, /if\(programmaticAudioMode\)manifest\.programmaticAudioMode=programmaticAudioMode/);
});

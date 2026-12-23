import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildProgrammaticAudioArgs, buildProgrammaticAudioMixArgs, buildSilentAudioArgs, buildProgrammaticSceneFilter, buildProgrammaticVideoArgs, programmaticAudioFilename, programmaticFontPath, resolveCaptionLanguage, resolveProgrammaticTheme } from "./programmatic-animation.mjs";

test("programmatic themes are allowlisted and unknown themes use generic", () => {
  assert.equal(resolveProgrammaticTheme("baby-sunrise"), "baby-sunrise");
  assert.equal(resolveProgrammaticTheme("untrusted"), "generic");
});

test("programmatic scene filter creates bounded moving graphic layers and Marathi text overlay", () => {
  const filter = buildProgrammaticSceneFilter({ width: 1920, height: 1080, durationSeconds: 8, sceneNumber: 2, theme: "moon-clouds", textFile: "/tmp/title.txt" });
  assert.match(filter, /zoompan=z=.*sin\(on\/45\)/);
  assert.doesNotMatch(filter, /drawbox=[^,]*sin\(t\*/);
  assert.match(filter, /drawtext=/);
  assert.match(filter, /NotoSansDevanagari-Regular.ttf/);
  assert.match(buildProgrammaticSceneFilter({ width: 1920, height: 1080, durationSeconds: 8, textFile: "/tmp/title.txt", language: "English" }), /NotoSans-Regular.ttf/);
});

test("caption languages are explicit and map to installed Noto fonts", () => {
  assert.equal(resolveCaptionLanguage("mr-IN"), "Marathi");
  assert.equal(resolveCaptionLanguage("Hindi"), "Hindi");
  assert.equal(resolveCaptionLanguage("en-US"), "English");
  assert.match(programmaticFontPath("English"), /NotoSans-Regular.ttf$/);
  assert.match(programmaticFontPath("Hindi"), /NotoSansDevanagari-Regular.ttf$/);
  assert.throws(() => resolveCaptionLanguage("French"), /support Marathi, Hindi, or English/);
});

test("narration is mixed with quiet local background music without a provider", () => {
  const args = buildProgrammaticAudioMixArgs({ durationSeconds: 12, narrationPath: "/tmp/voice.mp3", musicPath: "/tmp/music.mp3", outputPath: "/tmp/mix.m4a" });
  assert.ok(args.includes("/tmp/voice.mp3"));
  assert.ok(args.includes("/tmp/music.mp3"));
  assert.ok(args.some(value => String(value).includes("volume=0.14")));
  assert.ok(args.some(value => String(value).includes("amix=")));
  assert.throws(() => buildProgrammaticAudioMixArgs({ durationSeconds: 0, narrationPath: "a", musicPath: "b", outputPath: "c" }), /valid duration/);
});

test("programmatic scene audio filenames include the MP3 extension required by FFmpeg", () => {
  assert.equal(programmaticAudioFilename(0), "scene-0.audio.mp3");
  assert.equal(programmaticAudioFilename(59), "scene-59.audio.mp3");
  assert.throws(() => programmaticAudioFilename(-1), /between 0 and 59/);
  assert.throws(() => programmaticAudioFilename(60), /between 0 and 59/);
});

test("FFmpeg generates and ffprobe recognizes programmatic MP3 scene audio", { timeout: 30000 }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "programmatic-audio-"));
  try {
    const output = path.join(root, programmaticAudioFilename(0));
    const generated = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error",
      ...buildProgrammaticAudioArgs({ durationSeconds: 1.5, outputPath: output }).slice(1)], { encoding: "utf8" });
    if (generated.error?.code === "ENOENT") return;
    assert.equal(generated.status, 0, generated.stderr);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,codec_type",
      "-show_entries", "format=duration", "-of", "json", output], { encoding: "utf8" });
    assert.equal(probe.status, 0, probe.stderr);
    const metadata = JSON.parse(probe.stdout);
    assert.deepEqual(metadata.streams.map(stream => stream.codec_type), ["audio"]);
    assert.equal(metadata.streams[0].codec_name, "mp3");
    assert.ok(Number(metadata.format.duration) >= 1.4);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("silent programmatic audio writes a valid MP3 stream matching its filename", { timeout: 30000 }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "programmatic-silent-"));
  try {
    const output = path.join(root, programmaticAudioFilename(0));
    const args = buildSilentAudioArgs({ durationSeconds: 1.5, outputPath: output });
    assert.ok(args.includes("libmp3lame"));
    const generated = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args.slice(1)], { encoding: "utf8" });
    if (generated.error?.code === "ENOENT") return;
    assert.equal(generated.status, 0, generated.stderr);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,codec_type", "-of", "json", output], { encoding: "utf8" });
    assert.equal(probe.status, 0, probe.stderr);
    const metadata = JSON.parse(probe.stdout);
    assert.deepEqual(metadata.streams.map(stream => stream.codec_type), ["audio"]);
    assert.equal(metadata.streams[0].codec_name, "mp3");
    assert.throws(() => buildSilentAudioArgs({ durationSeconds: 0, outputPath: output }), /valid duration/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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


test("renders a programmatic scene through FFmpeg 5.1 with valid pixel geometry", { timeout: 30000 }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "programmatic-ffmpeg-"));
  try {
    const audio = path.join(root, "music.wav");
    const output = path.join(root, "scene.mp4");
    const madeAudio = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=1.5", audio], { encoding: "utf8" });
    if (madeAudio.error?.code === "ENOENT") return;
    assert.equal(madeAudio.status, 0, madeAudio.stderr);
    const args = buildProgrammaticVideoArgs({
      width: 640, height: 360, durationSeconds: 1.5, theme: "baby-sunrise",
      sceneNumber: 2, audioPath: audio, outputPath: output
    });
    const rendered = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args.slice(1)], { encoding: "utf8" });
    assert.equal(rendered.status, 0, rendered.stderr);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height",
      "-show_entries", "format=duration", "-of", "json", output], { encoding: "utf8" });
    assert.equal(probe.status, 0, probe.stderr);
    const metadata = JSON.parse(probe.stdout);
    assert.deepEqual(metadata.streams.map(stream => stream.codec_type).sort(), ["audio", "video"]);
    const video = metadata.streams.find(stream => stream.codec_type === "video");
    assert.equal(video.width, 640);
    assert.equal(video.height, 360);
    assert.ok(Number(metadata.format.duration) >= 1.4);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

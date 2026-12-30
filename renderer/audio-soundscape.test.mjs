import test from "node:test";
import assert from "node:assert/strict";
import { mixSoundscapeTracks } from "./audio-mix.mjs";

test("soundscape mixer rejects missing dialogue and unsafe layer definitions before ffmpeg", async () => {
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [{ role: "music" }] }), /dialogue track/);
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [{ role: "dialogue", audioBase64: "AAAA", mimeType: "audio/wav" }] }), /MIME type/);
});

test("soundscape fades require bounded values and an explicit duration for fade-out", async () => {
  const wav = Buffer.from("524946460400000057415645", "hex").toString("base64");
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [
    { role: "dialogue", audioBase64: wav, mimeType: "audio/wav", fadeOutSeconds: 1 }
  ] }), /fade-out requires a duration/);
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [
    { role: "dialogue", audioBase64: wav, mimeType: "audio/wav", fadeInSeconds: 31 }
  ] }), /fade durations/);
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [
    { role: "dialogue", audioBase64: wav, mimeType: "audio/wav", durationSeconds: 2, fadeInSeconds: 3 }
  ] }), /fade-in cannot exceed/);
});

test("soundscape mixer builds FFmpeg fade-in and fade-out filters before track delay", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("./audio-mix.mjs", import.meta.url), "utf8");
  assert.match(source, /afade=t=in:st=0:d=/);
  assert.match(source, /afade=t=out:st=/);
  assert.match(source, /trackFilters\.push\("adelay=/);
});


test("soundscape ducking response controls are bounded and configurable", async () => {
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [{ role: "dialogue", audioBase64: "AAAA", mimeType: "audio/wav" }], duckingSettings: { ratio: 25 } }), /ducking settings/);
  const source = await (await import("node:fs/promises")).readFile(new URL("./audio-mix.mjs", import.meta.url), "utf8");
  assert.match(source, /duckingSettings\.ratio/);
  assert.match(source, /duckingSettings\.attackMs/);
  assert.match(source, /duckingSettings\.releaseMs/);
  assert.match(source, /duckingSettings\.thresholdDb/);
  assert.match(source, /sidechaincompress=threshold=/);
});

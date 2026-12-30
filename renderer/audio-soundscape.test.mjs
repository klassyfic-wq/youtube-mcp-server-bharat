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
});

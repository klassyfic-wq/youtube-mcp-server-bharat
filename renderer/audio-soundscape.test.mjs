import test from "node:test";
import assert from "node:assert/strict";
import { mixSoundscapeTracks } from "./audio-mix.mjs";

test("soundscape mixer rejects missing dialogue and unsafe layer definitions before ffmpeg", async () => {
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [{ role: "music" }] }), /dialogue track/);
  await assert.rejects(() => mixSoundscapeTracks({ tracks: [{ role: "dialogue", audioBase64: "AAAA", mimeType: "audio/wav" }] }), /MIME type/);
});

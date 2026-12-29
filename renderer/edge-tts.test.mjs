import test from "node:test";
import assert from "node:assert/strict";
import { resolveEdgeTtsVoice, synthesizeLocalSpeech } from "./local-tts.mjs";

test("Edge TTS resolves the default Marathi, Hindi and English voices", () => {
  assert.equal(resolveEdgeTtsVoice("Marathi"), "mr-IN-AarohiNeural");
  assert.equal(resolveEdgeTtsVoice("Hindi"), "hi-IN-SwaraNeural");
  assert.equal(resolveEdgeTtsVoice("English"), "en-IN-NeerjaNeural");
});

test("Edge TTS accepts only a voice from the selected language", () => {
  assert.equal(resolveEdgeTtsVoice("Marathi", "mr-IN-ManoharNeural"), "mr-IN-ManoharNeural");
  assert.equal(resolveEdgeTtsVoice("Hindi", "hi-IN-MadhurNeural"), "hi-IN-MadhurNeural");
  assert.equal(resolveEdgeTtsVoice("English", "en-IN-PrabhatNeural"), "en-IN-PrabhatNeural");
  assert.throws(() => resolveEdgeTtsVoice("Marathi", "hi-IN-SwaraNeural"), /does not match/);
  assert.throws(() => resolveEdgeTtsVoice("Konkani"), /supports Marathi, Hindi and English/);
});

test("Edge TTS rejects unsupported languages before making a network request", async () => {
  await assert.rejects(
    () => synthesizeLocalSpeech({ text: "नमस्कार", language: "Konkani", provider: "edge-tts" }),
    /supports Marathi, Hindi and English/
  );
});

test("Edge TTS rejects blank and oversized text before invoking its CLI", async () => {
  await assert.rejects(
    () => synthesizeLocalSpeech({ text: "   ", language: "Marathi", provider: "edge-tts" }),
    /1 to 5000 characters/
  );
  await assert.rejects(
    () => synthesizeLocalSpeech({ text: "x".repeat(5001), language: "Marathi", provider: "edge-tts" }),
    /1 to 5000 characters/
  );
});

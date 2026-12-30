import test from "node:test";
import assert from "node:assert/strict";
import { resolveEdgeTtsVoice } from "./local-tts.mjs";

test("Edge TTS resolves default Marathi, Hindi and Indian English neural voices", () => {
  assert.equal(resolveEdgeTtsVoice("Marathi"), "mr-IN-AarohiNeural");
  assert.equal(resolveEdgeTtsVoice("Hindi"), "hi-IN-SwaraNeural");
  assert.equal(resolveEdgeTtsVoice("English"), "en-IN-NeerjaNeural");
});

test("Edge TTS accepts only a voice from the requested language family", () => {
  assert.equal(resolveEdgeTtsVoice("Hindi", "hi-IN-MadhurNeural"), "hi-IN-MadhurNeural");
  assert.throws(() => resolveEdgeTtsVoice("Hindi", "mr-IN-AarohiNeural"), /does not match/);
  assert.throws(() => resolveEdgeTtsVoice("Tamil"), /supports Marathi, Hindi and English/);
});

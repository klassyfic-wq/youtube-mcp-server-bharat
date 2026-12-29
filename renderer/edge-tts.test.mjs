import test from "node:test";
import assert from "node:assert/strict";
import { resolveEdgeTtsVoice, synthesizeLocalSpeech } from "./local-tts.mjs";
import { mkdtemp, writeFile, chmod, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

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

test("Edge TTS invokes the configured CLI and returns validated private MP3 audio", async () => {
  const previousBin = process.env.EDGE_TTS_BIN;
  const root = await mkdtemp(path.join(os.tmpdir(), "klassyfic-edge-tts-test-"));
  const fakeCli = path.join(root, "edge-tts");
  try {
    await writeFile(fakeCli, `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const media = args[args.indexOf("--write-media") + 1];
const subtitles = args[args.indexOf("--write-subtitles") + 1];
fs.writeFileSync(media, Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00]));
fs.writeFileSync(subtitles, "1\\n00:00:00,000 --> 00:00:01,000\\nनमस्कार\\n");
`);
    await chmod(fakeCli, 0o755);
    process.env.EDGE_TTS_BIN = fakeCli;
    const result = await synthesizeLocalSpeech({
      text: "नमस्कार",
      language: "Marathi",
      provider: "edge-tts",
      voiceModel: "mr-IN-ManoharNeural",
      outputDir: root
    });
    assert.equal(result.provider, "edge-tts");
    assert.equal(result.voiceModel, "mr-IN-ManoharNeural");
    assert.equal(result.mimeType, "audio/mpeg");
    assert.equal(result.bytes.toString("ascii", 0, 3), "ID3");
    assert.match(result.subtitles, /नमस्कार/);
  } finally {
    if (previousBin === undefined) delete process.env.EDGE_TTS_BIN;
    else process.env.EDGE_TTS_BIN = previousBin;
    await rm(root, { recursive: true, force: true });
  }
});

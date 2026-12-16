import test from "node:test";
import assert from "node:assert/strict";
import { buildFrameSequenceVideoArgs, mapWithConcurrency } from "./frame-render-utils.mjs";

test("frame conversion helper preserves input order with bounded concurrency", async () => {
  const values = await mapWithConcurrency([3, 1, 2], 2, async value => value * 2);
  assert.deepEqual(values, [6, 2, 4]);
});

test("frame conversion helper rejects invalid concurrency and worker", async () => {
  await assert.rejects(() => mapWithConcurrency([], 0, async value => value), /concurrency/);
  await assert.rejects(() => mapWithConcurrency([1], 1, null), /worker/);
});

test("generic frame sequence FFmpeg args validate dimensions, fps and duration", () => {
  const args = buildFrameSequenceVideoArgs({ width: 1920, height: 1080, durationSeconds: 2, framePattern: "frame-%05d.png", audioPath: "audio.wav", outputPath: "out.mp4" });
  assert.ok(args.includes("24"));
  assert.ok(args.some(value => value.includes("scale=1920:1080")));
  assert.ok(args.some(value => value.includes("crop=1920:1080")));
  assert.throws(() => buildFrameSequenceVideoArgs({ width: 100, height: 100, durationSeconds: 2, framePattern: "f", audioPath: "a", outputPath: "o" }), /dimensions/);
  assert.throws(() => buildFrameSequenceVideoArgs({ width: 1920, height: 1080, durationSeconds: 31, framePattern: "f", audioPath: "a", outputPath: "o" }), /30 seconds/);
});

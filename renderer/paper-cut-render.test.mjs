import test from "node:test";
import assert from "node:assert/strict";
import { buildPaperCutSceneFrames, buildPaperCutVideoArgs, resolvePaperCutAction, resolvePaperCutExpression } from "./paper-cut-render.mjs";

test("paper-cut renderer creates a bounded sequence of distinct HD character frames", () => {
  const frames = buildPaperCutSceneFrames({ durationSeconds: 1, width: 1920, height: 1080, action: "wave", title: "बाल हनुमान" });
  assert.equal(frames.length, 24);
  assert.ok(frames.every(frame => frame.includes('width="1920"') && frame.includes('height="1080"')));
  assert.notEqual(frames[0], frames[5]);
  assert.ok(frames[0].includes("बाल हनुमान"));
});

test("paper-cut actions and expressions are allowlisted", () => {
  assert.equal(resolvePaperCutAction("walk"), "walk");
  assert.equal(resolvePaperCutAction("untrusted"), "idle");
  assert.equal(resolvePaperCutExpression("surprised"), "surprised");
  assert.equal(resolvePaperCutExpression("untrusted"), "happy");
});

test("paper-cut scene and video durations are bounded", () => {
  assert.throws(() => buildPaperCutSceneFrames({ durationSeconds: 31, width: 1920, height: 1080 }), /no more than 30 seconds/);
  assert.throws(() => buildPaperCutVideoArgs({ width: 1920, height: 1080, durationSeconds: 31, framePattern: "f-%05d.png", audioPath: "a", outputPath: "o" }), /no more than 30 seconds/);
});

test("paper-cut video uses HD H.264 output and an explicit frame sequence", () => {
  const args = buildPaperCutVideoArgs({ width: 1920, height: 1080, durationSeconds: 5, framePattern: "/tmp/frame-%05d.png", audioPath: "/tmp/voice.m4a", outputPath: "/tmp/scene.mp4" });
  assert.ok(args.includes("24"));
  assert.ok(args.includes("/tmp/frame-%05d.png"));
  assert.ok(args.includes("slow"));
  assert.ok(args.includes("18"));
  assert.ok(args.includes("/tmp/scene.mp4"));
});

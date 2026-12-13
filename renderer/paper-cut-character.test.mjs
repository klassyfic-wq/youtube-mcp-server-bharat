import test from "node:test";
import assert from "node:assert/strict";
import { buildPaperCutFrameSequence, renderPaperCutHanumanFrame, resolvePaperCutAction } from "./paper-cut-character.mjs";

test("paper-cut character frame is a complete HD SVG with separated animated limb groups", () => {
  const svg = renderPaperCutHanumanFrame();
  assert.match(svg, /<svg[^>]+width="1920"[^>]+height="1080"/);
  assert.match(svg, /aria-label="Paper cut Bal Hanuman animation frame"/);
  assert.match(svg, /filter="url\(#paperShadow\)"/);
  assert.match(svg, /translate\(-138 52\) rotate\(/);
  assert.match(svg, /translate\(138 52\) rotate\(/);
  assert.match(svg, /Bal Hanuman/);
});

test("paper-cut actions produce time-varying character poses", () => {
  const first = renderPaperCutHanumanFrame({ action: "wave", timeSeconds: 0 });
  const second = renderPaperCutHanumanFrame({ action: "wave", timeSeconds: 0.2 });
  assert.notEqual(first, second);
  assert.match(first, /rotate\(-52/);
  assert.match(second, /rotate\(-/);
});

test("talk action opens and closes the mouth over time", () => {
  const closed = renderPaperCutHanumanFrame({ action: "talk", timeSeconds: 0 });
  const open = renderPaperCutHanumanFrame({ action: "talk", timeSeconds: 0.05 });
  assert.notEqual(closed, open);
  assert.match(open, /ry="\d+\.\d+"/);
});

test("paper-cut character blinks both eyes during idle motion", () => {
  const openEyes = renderPaperCutHanumanFrame({ timeSeconds: 0 });
  const blink = renderPaperCutHanumanFrame({ timeSeconds: 0.5 });
  assert.notEqual(openEyes, blink);
  assert.match(blink, /ry="2\\.0/);
});

test("paper-cut expressions change the mouth artwork", () => {
  const happy = renderPaperCutHanumanFrame({ expression: "happy" });
  const surprised = renderPaperCutHanumanFrame({ expression: "surprised" });
  assert.notEqual(happy, surprised);
  assert.match(surprised, /<ellipse cx="0" cy="0" rx="15" ry="21"/);
});

test("frame sequence is bounded and uses deterministic timestamps", () => {
  const frames = buildPaperCutFrameSequence({ durationSeconds: 1, fps: 12, action: "walk" });
  assert.equal(frames.length, 12);
  assert.ok(frames.every(frame => frame.startsWith("<svg")));
  assert.throws(() => buildPaperCutFrameSequence({ durationSeconds: 31 }), /no more than 30 seconds/);
  assert.throws(() => buildPaperCutFrameSequence({ durationSeconds: 1, fps: 120 }), /12 and 60 FPS/);
});

test("invalid dimensions are rejected and unknown actions fall back safely", () => {
  assert.throws(() => renderPaperCutHanumanFrame({ width: 100, height: 100 }), /dimensions/);
  assert.equal(resolvePaperCutAction("unknown"), "idle");
});

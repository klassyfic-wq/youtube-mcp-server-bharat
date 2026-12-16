import test from "node:test";
import assert from "node:assert/strict";
import { buildStoryPaperCutFrames, renderStoryPaperCutFrame } from "./story-paper-cut.mjs";

test("story Paper Cut generator renders a layered illustrated character scene at HD dimensions", () => {
  const svg = renderStoryPaperCutFrame({ title: "The Little Explorer", characterName: "Mira" });
  assert.match(svg, /width="1920" height="1080"/);
  assert.match(svg, /aria-label="Animated paper cut story with Mira"/);
  assert.match(svg, /id="paperShadow"/);
  assert.match(svg, /id="foxBody"/);
  assert.match(svg, /id="sky"/);
  assert.match(svg, /butterfly/);
  assert.match(svg, /fluffy fox tail/);
  assert.match(svg, /foreground flowers sway with wind/);
});

test("idle scenes animate environmental elements and character breathing", () => {
  const first = renderStoryPaperCutFrame({ action: "idle", timeSeconds: 0 });
  const next = renderStoryPaperCutFrame({ action: "idle", timeSeconds: 0.4 });
  assert.notEqual(first, next);
  assert.match(first, /translate\(/);
  assert.match(first, /rotate\(/);
});

test("walk, wave, talk and jump actions produce distinct articulated poses", () => {
  const poses = ["walk", "wave", "talk", "jump"].map(action => renderStoryPaperCutFrame({ action, timeSeconds: 0.2 }));
  assert.equal(new Set(poses).size, poses.length);
  assert.match(poses[0], /rotate\(/);
  assert.match(poses[1], /rotate\(/);
});

test("story Paper Cut title and character labels are XML escaped", () => {
  const svg = renderStoryPaperCutFrame({ title: "<unsafe>", characterName: "Mira & Co" });
  assert.match(svg, /&lt;unsafe&gt;/);
  assert.match(svg, /Mira &amp; Co/);
});

test("story Paper Cut scenes are bounded and generate 24fps frames", () => {
  const frames = buildStoryPaperCutFrames({ durationSeconds: 1, action: "jump" });
  assert.equal(frames.length, 24);
  assert.notEqual(frames[0], frames[4]);
  assert.throws(() => buildStoryPaperCutFrames({ durationSeconds: 31 }), /no more than 30 seconds/);
  assert.throws(() => renderStoryPaperCutFrame({ width: 100, height: 100 }), /dimensions/);
});

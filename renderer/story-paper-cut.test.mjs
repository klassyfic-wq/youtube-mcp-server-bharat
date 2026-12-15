import test from "node:test";
import assert from "node:assert/strict";
import { buildStoryPaperCutFrames, renderStoryPaperCutFrame } from "./story-paper-cut.mjs";

test("story Paper Cut generator renders reusable character art at HD dimensions", () => {
  const svg = renderStoryPaperCutFrame({ title: "The Little Explorer", characterName: "Mira" });
  assert.match(svg, /width="1920" height="1080"/);
  assert.match(svg, /aria-label="Paper Cut character Mira"/);
  assert.match(svg, /filter id="shadow"/);
  assert.match(svg, /<linearGradient id="shirt"/);
});

test("story Paper Cut actions produce real frame-to-frame movement", () => {
  const first = renderStoryPaperCutFrame({ action: "walk", timeSeconds: 0 });
  const next = renderStoryPaperCutFrame({ action: "walk", timeSeconds: 0.2 });
  assert.notEqual(first, next);
  assert.match(first, /rotate\(/);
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

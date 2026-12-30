import test from "node:test";
import assert from "node:assert/strict";
import { listMotionClips, resolveMotionClip, validateMotionCues, validatePropInteractions } from "./motion-library.mjs";

test("reusable locomotion and action clips expose stable profiles", () => {
  const clips = listMotionClips();
  for (const name of ["walk","run","dance","jump","sit"]) {
    const clip = clips.find(item => item.name === name);
    assert.ok(clip, name + " clip is registered");
    assert.ok(clip.duration > 0);
  }
  assert.equal(resolveMotionClip("run", { speed: 2 }).duration, 0.36);
});

test("motion cues are bounded, sorted and resolve clip parameters", () => {
  const cues = validateMotionCues([
    { action: "sit", startSeconds: 2, endSeconds: 3 },
    { action: "walk", startSeconds: 0, endSeconds: 2, speed: 1.25 }
  ], 3);
  assert.equal(cues[0].name, "walk");
  assert.equal(cues[0].speed, 1.25);
  assert.throws(() => validateMotionCues([{ action: "fly", startSeconds: 0, endSeconds: 1 }], 3));
  assert.throws(() => validateMotionCues([{ action: "run", startSeconds: 0, endSeconds: 4 }], 3));
});

test("prop interactions require safe IDs, supported states and in-scene timing", () => {
  const items = validatePropInteractions([
    { actorId: "hero", propId: "book1", propType: "book", state: "grip", startSeconds: 1, endSeconds: 2 }
  ], 3);
  assert.equal(items[0].hand, "right");
  const aligned = validatePropInteractions([{
    actorId: "hero", propId: "cup", propType: "cup", state: "grip",
    startSeconds: 0, endSeconds: 1, gripOffset: [0.08, -0.04, 0.12],
    gripRotation: [0, 0.5, -0.25]
  }], 2)[0];
  assert.deepEqual(aligned.gripOffset, [0.08, -0.04, 0.12]);
  assert.deepEqual(aligned.gripRotation, [0, 0.5, -0.25]);
  assert.throws(() => validatePropInteractions([{
    actorId: "hero", propId: "cup", propType: "cup", state: "grip",
    startSeconds: 0, endSeconds: 1, gripOffset: [0.6, 0, 0]
  }], 2), /gripOffset/);
  assert.throws(() => validatePropInteractions([{
    actorId: "hero", propId: "cup", propType: "cup", state: "grip",
    startSeconds: 0, endSeconds: 1, gripRotation: [0, 0, 4]
  }], 2), /gripRotation/);
  assert.throws(() => validatePropInteractions([
    { actorId: "../hero", propId: "book1", propType: "book", state: "grip", startSeconds: 1, endSeconds: 2 }
  ], 3));
});

test("motion cues expose bounded ease-in and ease-out blend durations", () => {
  const cues = validateMotionCues([
    { action: "wave", startSeconds: 0, endSeconds: 2, blendSeconds: 0.25 }
  ], 3);
  assert.equal(cues[0].blendSeconds, 0.25);
  assert.throws(() => validateMotionCues([
    { action: "wave", startSeconds: 0, endSeconds: 0.3, blendSeconds: 0.2 }
  ], 3), /blendSeconds/);
});

test("prop interaction timelines keep each prop ID bound to one physical prop type", () => {
  assert.throws(() => validatePropInteractions([
    { actorId: "lead", propId: "shared", propType: "ball", state: "grip", startSeconds: 0, endSeconds: 1 },
    { actorId: "friend", propId: "shared", propType: "book", state: "transfer", startSeconds: 1, endSeconds: 2 }
  ], 3), /cannot change type/);
});


test("motion cue windows reject overlap to keep the active animation deterministic", () => {
  assert.throws(() => validateMotionCues([
    { action: "walk", startSeconds: 0, endSeconds: 2 },
    { action: "run", startSeconds: 1.5, endSeconds: 3 }
  ], 3), /must not overlap/);
});

test("prop handoff timeline enforces grip, transfer and release ownership", () => {
  assert.throws(() => validatePropInteractions([
    { actorId: "friend", propId: "ball", propType: "ball", state: "release", startSeconds: 0, endSeconds: 1 }
  ], 3), /current prop holder/);
  assert.throws(() => validatePropInteractions([
    { actorId: "lead", propId: "ball", propType: "ball", state: "transfer", startSeconds: 0, endSeconds: 1 }
  ], 3), /current holder/);
  assert.throws(() => validatePropInteractions([
    { actorId: "lead", propId: "ball", propType: "ball", state: "grip", startSeconds: 0, endSeconds: 1 },
    { actorId: "friend", propId: "ball", propType: "ball", state: "release", startSeconds: 1, endSeconds: 2 }
  ], 3), /current prop holder/);
  assert.throws(() => validatePropInteractions([
    { actorId: "lead", propId: "ball", propType: "ball", state: "grip", startSeconds: 0, endSeconds: 1 },
    { actorId: "friend", propId: "ball", propType: "ball", state: "transfer", startSeconds: 0.8, endSeconds: 1.5 }
  ], 3), /cannot overlap/);
});


test("motion cues support a bounded smootherstep transition curve", () => {
  const [cue] = validateMotionCues([{ action: "walk", startSeconds: 0, endSeconds: 2, blendSeconds: 0.3, blendCurve: "smootherstep" }], 3);
  assert.equal(cue.blendCurve, "smootherstep");
  assert.throws(() => validateMotionCues([{ action: "walk", startSeconds: 0, endSeconds: 2, blendCurve: "overshoot" }], 3), /blendCurve/);
});


test("prop release physics exposes bounded restitution and friction", () => {
  const [item] = validatePropInteractions([{ actorId: "hero", propId: "ball", propType: "ball", state: "grip", startSeconds: 0, endSeconds: 1, restitution: 0.6, friction: 0.4 }], 2);
  assert.equal(item.restitution, 0.6);
  assert.equal(item.friction, 0.4);
  assert.throws(() => validatePropInteractions([{ actorId: "hero", propId: "ball", propType: "ball", state: "grip", startSeconds: 0, endSeconds: 1, restitution: 1 }], 2), /restitution and friction/);
});

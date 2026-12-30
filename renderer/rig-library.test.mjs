import test from "node:test";
import assert from "node:assert/strict";
import { listRigProfiles, resolveRigProfile } from "./rig-library.mjs";

test("reusable rig profiles expose stable proportions for stylized, chibi and heroic characters", () => {
  const profiles = listRigProfiles();
  assert.deepEqual(profiles.map(item => item.name), ["stylized", "chibi", "heroic", "athletic", "long-limbed", "miniature"]);
  assert.ok(resolveRigProfile("chibi").headScale > resolveRigProfile("stylized").headScale);
  assert.ok(resolveRigProfile("heroic").shoulderWidth > resolveRigProfile("stylized").shoulderWidth);
});

test("rig profile overrides are bounded and reject unknown profiles", () => {
  assert.equal(resolveRigProfile("stylized", { handScale: 1.2 }).handScale, 1.2);
  assert.throws(() => resolveRigProfile("unknown"), /Unsupported/);
  assert.throws(() => resolveRigProfile("chibi", { headScale: 2 }), /between 0.65 and 1.4/);
});

test("expanded rig profiles expose distinct athletic, long-limbed and miniature proportions", () => {
  const athletic = resolveRigProfile("athletic");
  const longLimbed = resolveRigProfile("long-limbed");
  const miniature = resolveRigProfile("miniature");
  assert.ok(athletic.shoulderWidth > resolveRigProfile("stylized").shoulderWidth);
  assert.ok(longLimbed.armLength > 1.2 && longLimbed.legLength > 1.2);
  assert.ok(miniature.headScale > 1.2 && miniature.handScale > 1.1);
});


test("reusable rig profiles expose independent hip width proportions", () => {
  const stylized = resolveRigProfile("stylized");
  const chibi = resolveRigProfile("chibi");
  const athletic = resolveRigProfile("athletic");
  assert.equal(stylized.hipWidth, 1);
  assert.ok(chibi.hipWidth < chibi.shoulderWidth);
  assert.ok(athletic.hipWidth < athletic.shoulderWidth);
  assert.equal(resolveRigProfile("heroic", { hipWidth: 1.24 }).hipWidth, 1.24);
  assert.throws(() => resolveRigProfile("heroic", { hipWidth: 1.8 }), /between 0.65 and 1.4/);
});

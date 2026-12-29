import test from "node:test";
import assert from "node:assert/strict";
import { listRigProfiles, resolveRigProfile } from "./rig-library.mjs";

test("reusable rig profiles expose stable proportions for stylized, chibi and heroic characters", () => {
  const profiles = listRigProfiles();
  assert.deepEqual(profiles.map(item => item.name), ["stylized", "chibi", "heroic"]);
  assert.ok(resolveRigProfile("chibi").headScale > resolveRigProfile("stylized").headScale);
  assert.ok(resolveRigProfile("heroic").shoulderWidth > resolveRigProfile("stylized").shoulderWidth);
});

test("rig profile overrides are bounded and reject unknown profiles", () => {
  assert.equal(resolveRigProfile("stylized", { handScale: 1.2 }).handScale, 1.2);
  assert.throws(() => resolveRigProfile("unknown"), /Unsupported/);
  assert.throws(() => resolveRigProfile("chibi", { headScale: 2 }), /between 0.65 and 1.4/);
});

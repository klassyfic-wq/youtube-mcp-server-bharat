import test from "node:test";
import assert from "node:assert/strict";
import { validateBlenderScene } from "./blender-render.mjs";

const base = {
  character: { name: "Mitra", palette: { body: "#d9a06c", clothing: "#4e79a7" } },
  action: "wave",
  expression: "happy"
};

test("Blender scene validation returns bounded render settings and palette", () => {
  const value = validateBlenderScene(base, { durationSeconds: 3, width: 1280, height: 720, fps: 24 });
  assert.equal(value.name, "Mitra");
  assert.equal(value.action, "wave");
  assert.equal(value.width, 1280);
  assert.equal(value.height, 720);
  assert.equal(value.colors.skin, "#d9a06c");
});

test("Blender scene validation rejects arbitrary actions, dimensions and long renders", () => {
  assert.throws(() => validateBlenderScene({ ...base, action: "execute_shell" }, { durationSeconds: 3 }), /action/);
  assert.throws(() => validateBlenderScene(base, { durationSeconds: 31 }), /duration/);
  assert.throws(() => validateBlenderScene(base, { durationSeconds: 3, width: 4096, height: 2160 }), /dimensions/);
  assert.throws(() => validateBlenderScene({ ...base, character: { name: "" } }, { durationSeconds: 3 }), /name/);
});

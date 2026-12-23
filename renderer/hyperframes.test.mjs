import test from "node:test";
import assert from "node:assert/strict";
import { buildHyperframesHtml, buildHyperframesRenderArgs } from "./hyperframes.mjs";

test("builds a deterministic sequential HyperFrames timeline", () => {
  const html = buildHyperframesHtml({ durations: [2, 3.5], width: 1920, height: 1080, assetNames: ["scene-0.mp4", "scene-1.mp4"] });
  assert.match(html, /data-composition-id="root"/);
  assert.match(html, /data-duration="2"/);
  assert.match(html, /data-start="2"/);
  assert.match(html, /data-duration="3.5"/);
  assert.match(html, /data-width="1920"/);
});

test("rejects mismatched or unsafe scene assets", () => {
  assert.throws(() => buildHyperframesHtml({ durations: [1], width: 1920, height: 1080, assetNames: ["../escape.mp4"] }));
  assert.throws(() => buildHyperframesHtml({ durations: [1, 2], width: 1920, height: 1080, assetNames: ["scene-0.mp4"] }));
});

test("uses the selected frame rate in the HyperFrames render command", () => {
  assert.deepEqual(buildHyperframesRenderArgs({ fps: 24, outputPath: "/tmp/out.mp4" }), ["render", "--output", "/tmp/out.mp4", "--fps", "24", "--quality", "high"]);
  assert.throws(() => buildHyperframesRenderArgs({ fps: 120, outputPath: "/tmp/out.mp4" }), /frame rate/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { resolveRenderConfig } from "./render-config.mjs";

test("resolves landscape, portrait and square output dimensions", () => {
  assert.deepEqual(
    (({ width, height }) => ({ width, height }))(resolveRenderConfig({ aspectRatio: "16:9", outputResolution: "1080p" })),
    { width: 1920, height: 1080 }
  );
  assert.deepEqual(
    (({ width, height }) => ({ width, height }))(resolveRenderConfig({ aspectRatio: "9:16", outputResolution: "720p" })),
    { width: 720, height: 1280 }
  );
  assert.deepEqual(
    (({ width, height }) => ({ width, height }))(resolveRenderConfig({ aspectRatio: "1:1", outputResolution: "720p" })),
    { width: 720, height: 720 }
  );
});

test("keeps HyperFrames for cuts and safely falls back to FFmpeg for transitions", () => {
  assert.equal(resolveRenderConfig({ renderRuntime: "hyperframes", transitionStyle: "cut" }).renderRuntime, "hyperframes");
  assert.equal(resolveRenderConfig({ renderRuntime: "hyperframes", transitionStyle: "fade" }).renderRuntime, "ffmpeg");
});

test("rejects unsupported frame rates and output formats", () => {
  assert.throws(() => resolveRenderConfig({ frameRate: 60 }), /frameRate must be 24 or 30/);
  assert.throws(() => resolveRenderConfig({ outputResolution: "4k" }), /outputResolution must be 1080p or 720p/);
  assert.throws(() => resolveRenderConfig({ aspectRatio: "4:3" }), /aspectRatio must be 16:9, 9:16 or 1:1/);
});

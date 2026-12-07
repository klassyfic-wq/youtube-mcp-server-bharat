import test from "node:test";
import assert from "node:assert/strict";
import { resolveGoogleFlowAssetPath } from "./google-flow-assets.mjs";

const jobId = "861d38bc-7501-40a2-89af-d43ff0c1b370";

test("resolves only the exact private object path for a scene", () => {
  assert.equal(
    resolveGoogleFlowAssetPath({ dataDir: "/data", jobId, sceneNumber: 2, assetPath: "google-flow-imports/" + jobId + "/scene-2.mp4" }),
    "/data/google-flow-imports/" + jobId + "/scene-2.mp4",
  );
});

test("rejects traversal and paths belonging to another scene", () => {
  assert.throws(() => resolveGoogleFlowAssetPath({ dataDir: "/data", jobId, sceneNumber: 2, assetPath: "../secret.mp4" }), /does not match/);
  assert.throws(() => resolveGoogleFlowAssetPath({ dataDir: "/data", jobId, sceneNumber: 2, assetPath: "google-flow-imports/" + jobId + "/scene-3.mp4" }), /does not match/);
});

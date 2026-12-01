import test from "node:test";
import assert from "node:assert/strict";
import { reconcileCloudRunResult } from "./cloud-run-reconcile.mjs";

test("successful execution waits for the worker's preview_ready record without persisting stale state", () => {
  const record = { status: "rendering", executionName: "projects/p/locations/r/jobs/j/executions/e" };
  const result = reconcileCloudRunResult(record, {
    completionTime: "2026-12-02T00:00:00Z",
    conditions: [{ type: "Completed", state: "CONDITION_SUCCEEDED" }]
  });
  assert.equal(result.record.status, "rendering");
  assert.equal(result.record.executionState, "succeeded");
  assert.equal(result.record.resultVisibilityPending, true);
  assert.equal(result.persist, false);
});

test("worker preview_ready result remains authoritative", () => {
  const record = { status: "preview_ready", previewPath: "/data/job/preview.mp4", byteLength: 1234 };
  const result = reconcileCloudRunResult(record, {
    completionTime: "2026-12-02T00:00:00Z",
    conditions: [{ type: "Completed", state: "CONDITION_SUCCEEDED" }]
  });
  assert.equal(result.record.status, "preview_ready");
  assert.equal(result.record.previewPath, record.previewPath);
  assert.equal(result.persist, false);
});

test("failed execution persists a failure when no worker terminal record is visible", () => {
  const record = { status: "rendering" };
  const result = reconcileCloudRunResult(record, {
    completionTime: "2026-12-02T00:00:00Z",
    conditions: [{ type: "Completed", state: "CONDITION_FAILED", reason: "TaskFailed" }]
  });
  assert.equal(result.record.status, "failed");
  assert.match(result.record.error, /execution failed/);
  assert.equal(result.persist, true);
});

test("non-terminal execution leaves the record unchanged", () => {
  const record = { status: "queued" };
  const result = reconcileCloudRunResult(record, { conditions: [{ type: "Completed", state: "CONDITION_UNKNOWN" }] });
  assert.equal(result.record, record);
  assert.equal(result.persist, false);
});

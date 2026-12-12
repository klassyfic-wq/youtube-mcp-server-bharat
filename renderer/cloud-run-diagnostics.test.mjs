import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("production E2E failure diagnostics collect Cloud Run stdout and stderr separately", async () => {
  const script = await readFile(new URL("../.github/scripts/production-e2e-render-shorts.sh", import.meta.url), "utf8");
  assert.match(script, /run\.googleapis\.com%2Fstdout/);
  assert.match(script, /run\.googleapis\.com%2Fstderr/);
  assert.match(script, /--order=asc/);
  assert.match(script, /render_pipeline_failed/);
  assert.match(script, /render_command_failed/);
});

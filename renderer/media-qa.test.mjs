import test from "node:test";
import assert from "node:assert/strict";
import { inspectMediaFile } from "./media-qa.mjs";

test("media QA rejects missing file input without spawning external tools", async () => {
  await assert.rejects(() => inspectMediaFile({}), /file path/);
});

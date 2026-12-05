import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("production Shorts E2E request contains real SRT line breaks", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "shorts-request-test-"));
  try {
    const output = path.join(dir, "request.json");
    const result = spawnSync("python3", [
      ".github/scripts/build-shorts-request.py",
      output,
      "https://storage.googleapis.com/example/source.mp4",
      "3.25",
    ], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const payload = JSON.parse(await readFile(output, "utf8"));
    assert.equal(
      payload.subtitlesSrt,
      "1\n00:00:00,000 --> 00:00:03,250\nनमस्कार! आपल्या चॅनेलमध्ये स्वागत आहे.\n",
    );
    assert.equal(payload.subtitlesSrt.includes("\\n"), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

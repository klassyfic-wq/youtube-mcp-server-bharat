import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

test("Shorts request builder can omit duplicate captions on an already-captioned render", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shorts-request-"));
  try {
    const output = path.join(dir, "request.json");
    const result = spawnSync("python3", [".github/scripts/build-shorts-request.py", output, "https://media.example/render.mp4", "14.5", ""], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const payload = JSON.parse(readFileSync(output, "utf8"));
    assert.equal(payload.sourceVideoUrl, "https://media.example/render.mp4");
    assert.equal(payload.endSeconds, 14.5);
    assert.equal(payload.subtitlesSrt, "");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Shorts request builder retains the legacy default subtitle when none is specified", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shorts-request-"));
  try {
    const output = path.join(dir, "request.json");
    const result = spawnSync("python3", [".github/scripts/build-shorts-request.py", output, "https://media.example/render.mp4", "12"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const payload = JSON.parse(readFileSync(output, "utf8"));
    assert.match(payload.subtitlesSrt, /नमस्कार/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

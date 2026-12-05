import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSceneJoinArgs, buildSceneVideoFilter } from "./video-effects.mjs";

test("builds a vertical scene filter with subtle push-in motion", () => {
  const filter = buildSceneVideoFilter({ width: 1080, height: 1920, durationSeconds: 30, sceneNumber: 1 });
  assert.ok(filter.includes("scale=1080:1920"));
  assert.ok(filter.includes("zoompan=z='min(1.0+0.08*on/900,1.08)'"));
  assert.ok(filter.includes("d=1:s=1080x1920:fps=30"));
});

test("alternates to a subtle pull-back on even-numbered scenes", () => {
  const filter = buildSceneVideoFilter({ width: 1920, height: 1080, durationSeconds: 10, sceneNumber: 2 });
  assert.ok(filter.includes("max(1.08-0.08*on/300,1.0)"));
});

test("renders Marathi overlay text separately from generated imagery", () => {
  const filter = buildSceneVideoFilter({ width: 1080, height: 1920, durationSeconds: 12, sceneNumber: 3, overlayFile: "/tmp/yt-render-test/scene-1.overlay.txt" });
  assert.ok(filter.includes("drawtext="));
  assert.ok(filter.includes("NotoSansDevanagari-Regular.ttf"));
  assert.ok(filter.includes("textfile=/tmp/yt-render-test/scene-1.overlay.txt"));
});

test("rejects invalid dimensions, duration and scene numbers", () => {
  assert.throws(() => buildSceneVideoFilter({ width: 0, height: 1920, durationSeconds: 5 }), /dimensions/);
  assert.throws(() => buildSceneVideoFilter({ width: 1080, height: 1920, durationSeconds: 3601 }), /duration/);
  assert.throws(() => buildSceneVideoFilter({ width: 1080, height: 1920, durationSeconds: 5, sceneNumber: 0 }), /Scene number/);
});

test("builds sequential xfade and audio crossfade transitions from the scene plan", () => {
  const args = buildSceneJoinArgs({ clipPaths: ["/tmp/a.mp4", "/tmp/b.mp4", "/tmp/c.mp4", "/tmp/d.mp4"], durations: [5, 6, 7, 8], transitions: ["fade", "cut", "dissolve", "slide"], outputPath: "/tmp/joined.mp4" });
  const graph = args[args.indexOf("-filter_complex") + 1];
  assert.match(graph, /\\[0:v\\]fps=30,settb=AVTB,setpts=PTS-STARTPTS,format=yuv420p,setsar=1\\[v0\\]/);
  assert.match(graph, /\\[1:v\\]fps=30,settb=AVTB,setpts=PTS-STARTPTS,format=yuv420p,setsar=1\\[normalized1\\]/);
  assert.match(graph, /\\[v0\\]\\[normalized1\\]xfade=transition=fade/);
  assert.match(graph, /xfade=transition=fade:duration=0\.010:offset=4\.990/);
  assert.match(graph, /xfade=transition=dissolve:duration=0\.350:offset=10\.640/);
  assert.match(graph, /xfade=transition=slideleft/);
  assert.match(graph, /acrossfade/);
});

test("copies a single scene without applying a transition", () => {
  const args = buildSceneJoinArgs({ clipPaths: ["/tmp/a.mp4"], durations: [5], outputPath: "/tmp/joined.mp4" });
  assert.deepEqual(args, ["-y", "-i", "/tmp/a.mp4", "-c", "copy", "/tmp/joined.mp4"]);
});

test("joins mixed 24fps and 30fps clips without xfade timebase errors", { timeout: 30000 }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "mixed-fps-xfade-"));
  try {
    const first = path.join(root, "24fps.mp4");
    const second = path.join(root, "30fps.mp4");
    const output = path.join(root, "joined.mp4");
    for (const [file, fps, color] of [[first, 24, "red"], [second, 30, "blue"]]) {
      const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", `color=c=${color}:s=320x180:r=${fps}:d=2`,
        "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
        "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file], { encoding: "utf8" });
      if (made.error?.code === "ENOENT") return;
      assert.equal(made.status, 0, made.stderr);
    }
    const args = buildSceneJoinArgs({ clipPaths: [first, second], durations: [2, 2], transitions: ["cut", "dissolve"], outputPath: output });
    const joined = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args.slice(1)], { encoding: "utf8" });
    assert.equal(joined.status, 0, joined.stderr);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", output], { encoding: "utf8" });
    assert.equal(probe.status, 0, probe.stderr);
    assert.match(probe.stdout, /video/);
    assert.match(probe.stdout, /audio/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

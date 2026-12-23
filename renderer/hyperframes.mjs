import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

function safeNumber(value) {
  if (!Number.isFinite(value) || value < 0) throw new Error("HyperFrames timeline contains an invalid time value.");
  return Number(value.toFixed(3));
}

export function buildHyperframesHtml({ durations, width, height, assetNames }) {
  if (!Array.isArray(durations) || !durations.length || durations.length !== assetNames.length) {
    throw new Error("HyperFrames needs one asset for every scene duration.");
  }
  if (![1080, 1920].includes(width) || ![1080, 1920].includes(height)) throw new Error("HyperFrames viewport dimensions are invalid.");
  let cursor = 0;
  const clips = durations.map((duration, index) => {
    const start = safeNumber(cursor);
    const length = safeNumber(duration);
    if (length <= 0 || !/^scene-\d+\.mp4$/.test(assetNames[index])) throw new Error("HyperFrames scene asset or duration is invalid.");
    cursor += length;
    return `<video class="clip scene" data-start="${start}" data-duration="${length}" data-track-index="0" src="assets/${assetNames[index]}"></video>`;
  }).join("\n");
  const total = safeNumber(cursor);
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
#root{position:relative;width:100%;height:100%;background:#000}
.scene{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
</style></head>
<body><div id="root" data-composition-id="root" data-start="0" data-duration="${total}" data-width="${width}" data-height="${height}">
${clips}
</div></body></html>`;
}

function execute(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-6000); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error(`HyperFrames exited ${code}: ${stderr.slice(-3000)}`)));
  });
}

export function buildHyperframesRenderArgs({ fps = 30, outputPath } = {}) {
  if (!Number.isInteger(fps) || fps < 1 || fps > 60) throw new Error("HyperFrames frame rate must be between 1 and 60 fps.");
  if (typeof outputPath !== "string" || !outputPath) throw new Error("HyperFrames output path is required.");
  return ["render", "--output", outputPath, "--fps", String(fps), "--quality", "high"];
}

export async function renderHyperframesTimeline({ clipPaths, durations, width, height, fps = 30, outputPath, workDir }) {
  if (!Array.isArray(clipPaths) || !clipPaths.length || clipPaths.length !== durations.length) throw new Error("HyperFrames clip and duration counts do not match.");
  const projectDir = path.join(workDir, "hyperframes-project");
  const assetsDir = path.join(projectDir, "assets");
  await mkdir(assetsDir, { recursive: true });
  const assetNames = clipPaths.map((_, index) => `scene-${index}.mp4`);
  await Promise.all(clipPaths.map((source, index) => copyFile(source, path.join(assetsDir, assetNames[index]))));
  await writeFile(path.join(projectDir, "index.html"), buildHyperframesHtml({ durations, width, height, assetNames }), "utf8");
  await execute("hyperframes", buildHyperframesRenderArgs({ fps, outputPath }), projectDir);
  return outputPath;
}

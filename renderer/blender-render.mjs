import { spawn } from "node:child_process";
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ACTIONS = new Set(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]);
const EXPRESSIONS = new Set(["happy","sad","surprised","angry","thinking","neutral"]);

export function validateBlenderScene(scene, options = {}) {
  if (!scene || typeof scene !== "object" || Array.isArray(scene)) throw new TypeError("Blender scene must be an object.");
  if (!scene.character || typeof scene.character !== "object" || Array.isArray(scene.character)) throw new Error("Blender scene requires a character specification.");
  const name = typeof scene.character.name === "string" ? scene.character.name.trim() : "";
  if (!name || name.length > 80) throw new Error("Blender character name must contain 1 to 80 characters.");
  const action = scene.action ?? "idle";
  const expression = scene.expression ?? "happy";
  if (!ACTIONS.has(action)) throw new Error("Unsupported Blender character action.");
  if (!EXPRESSIONS.has(expression)) throw new Error("Unsupported Blender character expression.");
  const durationSeconds = Number(options.durationSeconds ?? scene.durationSeconds);
  const width = Number(options.width ?? 1280);
  const height = Number(options.height ?? 720);
  const fps = Number(options.fps ?? 24);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) throw new Error("Blender scene duration must be greater than 0 and no more than 30 seconds.");
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 1920 || height > 1920) throw new Error("Blender render dimensions must be within 320x180 and 1920x1920.");
  if (![24,30].includes(fps)) throw new Error("Blender frame rate must be 24 or 30.");
  const palette = scene.character.palette ?? {};
  const color = (value, fallback) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return {
    name, action, expression, durationSeconds, width, height, fps,
    colors: {
      skin: color(palette.body, "#d9a06c"),
      hair: color(palette.hair, "#342b2a"),
      clothes: color(palette.clothing, "#4e79a7"),
      accent: color(palette.accent, "#f0c45b"),
      background: color(palette.background, "#8fc9e8"),
      eyes: color(scene.character.appearance?.eyeColor, "#292525")
    },
    environment: ["meadow","forest","city","space","beach","room","mountain"].includes(scene.background?.environment) ? scene.background.environment : "meadow",
    mouthCues: (() => {\n      const cues = Array.isArray(scene.mouthCues) ? scene.mouthCues : [];\n      if (cues.length > 1000) throw new Error("Blender mouth cue count cannot exceed 1000.");\n      return cues.map(cue => {\n        if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0 || cue.end <= cue.start || cue.end > durationSeconds + 0.25 || !["A","B","C","D","E","F","G","H","X"].includes(cue.shape)) throw new Error("Blender mouth cue is invalid.");\n        return { start: cue.start, end: cue.end, shape: cue.shape };\n      });\n    })(),\n    seed: Number.isInteger(scene.seed) ? scene.seed : 17
  };
}

function run(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"], env: process.env });
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) { settled = true; reject(new Error("Blender render exceeded its time budget.")); }
    }, timeoutMs);
    child.stderr.on("data", chunk => {
      stderr += chunk.toString();
      if (stderr.length > 16000) stderr = stderr.slice(-16000);
    });
    child.on("error", error => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(new Error("Unable to start Blender: " + error.message)); }
    });
    child.on("close", code => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) return resolve();
      reject(new Error("Blender exited " + code + ": " + stderr.slice(-5000)));
    });
  });
}

export async function renderBlenderScene({ scene, durationSeconds, width, height, fps = 24, workDir, timeoutMs = 900000 }) {
  const config = validateBlenderScene(scene, { durationSeconds, width, height, fps });
  if (typeof workDir !== "string" || !path.isAbsolute(workDir)) throw new Error("Blender work directory must be an absolute path.");
  const outputDir = path.join(workDir, "blender-frames");
  await mkdir(outputDir, { recursive: true });
  const configPath = path.join(workDir, "blender-scene.json");
  await writeFile(configPath, JSON.stringify({ ...config, outputDir }), { mode: 0o600 });
  const scriptPath = process.env.BLENDER_SCENE_SCRIPT || path.join(ROOT, "blender_scene.py");
  await stat(scriptPath).catch(() => { throw new Error("Blender scene script is missing from the renderer image."); });
  await run(process.env.BLENDER_BIN || "blender", [
    "--background", "--factory-startup", "--python", scriptPath, "--", configPath
  ], timeoutMs);
  const expectedFrames = Math.ceil(config.durationSeconds * config.fps);
  const first = path.join(outputDir, "frame-00000.png");
  const last = path.join(outputDir, "frame-" + String(expectedFrames - 1).padStart(5, "0") + ".png");
  await stat(first).catch(() => { throw new Error("Blender did not produce the first expected frame."); });
  await stat(last).catch(() => { throw new Error("Blender did not produce the final expected frame."); });
  return { framePattern: path.join(outputDir, "frame-%05d.png"), frameCount: expectedFrames, outputDir };
}

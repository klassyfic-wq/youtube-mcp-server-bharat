import { buildPaperCutFrameSequence } from "./paper-cut-character.mjs";

export const PAPER_CUT_FPS = 24;

export async function mapWithConcurrency(items, concurrency, worker) {
  if (!Array.isArray(items)) throw new TypeError("Paper-cut tasks must be an array.");
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    throw new Error("Paper-cut conversion concurrency must be an integer between 1 and 8.");
  }
  if (typeof worker !== "function") throw new TypeError("Paper-cut task worker must be a function.");
  const results = new Array(items.length);
  let nextIndex = 0;
  let failed = false;
  let firstError;
  async function consume() {
    while (!failed) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        if (!failed) firstError = error;
        failed = true;
      }
    }
  }
  // Drain every in-flight worker before rejecting so callers can safely clean up
  // the frame directory without racing child processes that are still writing.
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, consume));
  if (failed) throw firstError;
  return results;
}

export const MAX_PAPER_CUT_SCENE_SECONDS = 30;

export function resolvePaperCutAction(value = "idle") {
  return ["idle", "wave", "talk", "walk", "jump"].includes(value) ? value : "idle";
}

export function resolvePaperCutExpression(value = "happy") {
  return ["happy", "surprised", "thinking", "sad", "angry"].includes(value) ? value : "happy";
}

export function buildPaperCutSceneFrames({ durationSeconds, width, height, action = "idle", expression = "happy", title = "Bal Hanuman" }) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > MAX_PAPER_CUT_SCENE_SECONDS) {
    throw new Error("Paper-cut scene duration must be greater than 0 and no more than 30 seconds.");
  }
  return buildPaperCutFrameSequence({
    durationSeconds,
    fps: PAPER_CUT_FPS,
    width,
    height,
    action: resolvePaperCutAction(action),
    expression: resolvePaperCutExpression(expression),
    title
  });
}

export function buildPaperCutVideoArgs({ width, height, durationSeconds, framePattern, audioPath, outputPath }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 3840 || height > 2160) {
    throw new Error("Paper-cut video dimensions must be valid HD dimensions.");
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > MAX_PAPER_CUT_SCENE_SECONDS) {
    throw new Error("Paper-cut scene duration must be greater than 0 and no more than 30 seconds.");
  }
  if (!framePattern || !audioPath || !outputPath) throw new Error("Paper-cut video requires frames, audio, and output paths.");
  return [
    "-y", "-framerate", String(PAPER_CUT_FPS), "-i", framePattern, "-i", audioPath,
    "-t", String(durationSeconds), "-map", "0:v:0", "-map", "1:a:0", "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-shortest", outputPath
  ];
}

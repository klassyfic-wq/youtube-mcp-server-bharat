export async function mapWithConcurrency(items, concurrency, worker) {
  if (!Array.isArray(items)) throw new TypeError("Frame tasks must be an array.");
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    throw new Error("Frame conversion concurrency must be an integer between 1 and 8.");
  }
  if (typeof worker !== "function") throw new TypeError("Frame task worker must be a function.");
  const results = new Array(items.length);
  let nextIndex = 0;
  let failed = false;
  let firstError;
  async function consume() {
    while (!failed) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try { results[index] = await worker(items[index], index); }
      catch (error) { if (!failed) firstError = error; failed = true; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, consume));
  if (failed) throw firstError;
  return results;
}

export function buildFrameSequenceVideoArgs({ width, height, durationSeconds, framePattern, audioPath, outputPath, fps = 24 }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 3840 || height > 2160) {
    throw new Error("Frame-sequence video dimensions must be valid HD dimensions.");
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) {
    throw new Error("Frame-sequence scene duration must be greater than 0 and no more than 30 seconds.");
  }
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw new Error("Frame-sequence frame rate must be between 1 and 30 fps.");
  if (!framePattern || !audioPath || !outputPath) throw new Error("Frame-sequence video requires frames, audio, and output paths.");
  return [
    "-y", "-framerate", String(fps), "-i", framePattern, "-i", audioPath,
    "-t", String(durationSeconds), "-map", "0:v:0", "-map", "1:a:0",
    "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-shortest", outputPath
  ];
}

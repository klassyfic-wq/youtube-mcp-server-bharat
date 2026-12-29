import { spawn } from "node:child_process";

const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;

function run(command, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "", settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) { settled = true; reject(new Error(command + " media inspection timed out.")); }
    }, timeoutMs);
    child.stdout.on("data", chunk => { stdout = (stdout + chunk.toString()).slice(-2_000_000); });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-100_000); });
    child.on("error", error => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(new Error(command + " is unavailable: " + error.message)); }
    });
    child.on("close", code => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(command + " exited " + code + ": " + stderr.slice(-5000)));
    });
  });
}

export async function probeMedia(filePath, { ffprobeBin = process.env.FFPROBE_BIN || "ffprobe", timeoutMs = 30000 } = {}) {
  if (typeof filePath !== "string" || !filePath.trim()) throw new Error("A media file path is required.");
  const { stdout } = await run(ffprobeBin, [
    "-v", "error", "-show_entries",
    "format=duration,size,format_name:stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,duration",
    "-of", "json", filePath
  ], timeoutMs);
  let data;
  try { data = JSON.parse(stdout); } catch { throw new Error("ffprobe returned invalid JSON."); }
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const video = streams.find(stream => stream.codec_type === "video");
  const audio = streams.find(stream => stream.codec_type === "audio");
  const duration = finite(data.format?.duration) ?? finite(video?.duration) ?? finite(audio?.duration);
  if (!video || !duration || duration <= 0) throw new Error("Media is missing a readable video stream or positive duration.");
  return {
    durationSeconds: duration,
    sizeBytes: finite(data.format?.size),
    formatName: typeof data.format?.format_name === "string" ? data.format.format_name : null,
    video: {
      codec: video.codec_name || null,
      width: finite(video.width),
      height: finite(video.height),
      frameRate: video.avg_frame_rate || video.r_frame_rate || null
    },
    audio: audio ? {
      codec: audio.codec_name || null,
      sampleRate: finite(audio.sample_rate),
      channels: finite(audio.channels)
    } : null
  };
}

function parseIntervals(stderr, marker) {
  const values = [];
  const expression = new RegExp(marker + ".*?black_start:([0-9.]+).*?black_end:([0-9.]+)", "g");
  let match;
  while ((match = expression.exec(stderr))) values.push({ start: Number(match[1]), end: Number(match[2]) });
  return values;
}

export async function inspectMediaQuality(filePath, {
  ffmpegBin = process.env.FFMPEG_BIN || "ffmpeg",
  ffprobeBin = process.env.FFPROBE_BIN || "ffprobe",
  expectedWidth,
  expectedHeight,
  expectedFps,
  expectedDurationSeconds,
  durationToleranceSeconds = 0.75,
  requireAudio = true,
  maxBlackSeconds = 0.35,
  maxFreezeSeconds = 1.5,
  maxSilenceSeconds = 2.0,
  minAudioPeakDb = -55,
  maxAudioPeakDb = -0.5,
  timeoutMs = 180000
} = {}) {
  const media = await probeMedia(filePath, { ffprobeBin, timeoutMs: Math.min(timeoutMs, 30000) });
  const checks = [];
  const add = (name, passed, details) => checks.push({ name, passed: Boolean(passed), details });
  add("video_stream", Boolean(media.video), media.video);
  if (expectedWidth !== undefined) add("width", media.video.width === expectedWidth, { expected: expectedWidth, actual: media.video.width });
  if (expectedHeight !== undefined) add("height", media.video.height === expectedHeight, { expected: expectedHeight, actual: media.video.height });
  if (expectedDurationSeconds !== undefined) add("duration", Math.abs(media.durationSeconds - expectedDurationSeconds) <= durationToleranceSeconds, { expected: expectedDurationSeconds, actual: media.durationSeconds, tolerance: durationToleranceSeconds });
  if (expectedFps !== undefined) {
    const [numerator, denominator = "1"] = String(media.video.frameRate || "").split("/");
    const actual = Number(numerator) / Number(denominator);
    add("frame_rate", Number.isFinite(actual) && Math.abs(actual - expectedFps) < 0.05, { expected: expectedFps, actual });
  }
  add("audio_stream", !requireAudio || Boolean(media.audio), { required: requireAudio, present: Boolean(media.audio) });

  const filters = ["blackdetect=d=0.1:pix_th=0.10", "freezedetect=n=-50dB:d=0.5"];
  if (media.audio) filters.push("silencedetect=noise=-50dB:d=0.5", "volumedetect");
  const analysis = await run(ffmpegBin, ["-hide_banner", "-i", filePath, "-vf", filters.slice(0, 2).join(","), ...(media.audio ? ["-af", filters.slice(2, 3)[0]] : []), "-f", "null", "-"], timeoutMs);
  const log = analysis.stderr;
  const blackIntervals = parseIntervals(log, "blackdetect");
  const freezeDurations = [...log.matchAll(/freeze_duration:([0-9.]+)/g)].map(match => Number(match[1]));
  const silenceDurations = [...log.matchAll(/silence_duration:([0-9.]+)/g)].map(match => Number(match[1]));
  const peakMatch = log.match(/max_volume:\s*(-?[0-9.]+)\s*dB/i);
  const peakDb = peakMatch ? Number(peakMatch[1]) : null;
  const blackSeconds = blackIntervals.reduce((sum, interval) => sum + Math.max(0, interval.end - interval.start), 0);
  const freezeSeconds = freezeDurations.reduce((sum, value) => sum + value, 0);
  const silenceSeconds = silenceDurations.reduce((sum, value) => sum + value, 0);
  add("black_frames", blackSeconds <= maxBlackSeconds, { blackSeconds, maxBlackSeconds, intervals: blackIntervals });
  add("frozen_frames", freezeSeconds <= maxFreezeSeconds, { freezeSeconds, maxFreezeSeconds });
  if (media.audio) {
    add("audio_silence", silenceSeconds <= maxSilenceSeconds, { silenceSeconds, maxSilenceSeconds });
    add("audio_peak", peakDb !== null && peakDb >= minAudioPeakDb && peakDb <= maxAudioPeakDb, { peakDb, minAudioPeakDb, maxAudioPeakDb });
  }
  return { status: checks.every(check => check.passed) ? "passed" : "failed", media, checks };
}

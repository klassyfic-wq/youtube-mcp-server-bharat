import test from "node:test";
import assert from "node:assert/strict";
import { inspectMediaFile } from "./media-qa.mjs";
import { mkdtemp, writeFile, chmod, rm, readFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

test("media QA diagnostic parsers use whitespace-aware FFmpeg metadata patterns", async () => {
  const source = await readFile(new URL("./media-qa.mjs", import.meta.url), "utf8");
  for (const pattern of [
    "black_start:\\s*", "black_end:\\s*", "freeze_start:\\s*",
    "freeze_end:\\s*", "silence_start:\\s*", "silence_end:\\s*",
    "max_volume:\\s*", "mean_volume:\\s*"
  ]) assert.ok(source.includes(pattern), "missing FFmpeg parser pattern " + pattern);
});

test("media QA rejects missing file input without spawning external tools", async () => {
  await assert.rejects(() => inspectMediaFile({}), /file path/);
});

async function createQaCommands(directory, mean, peak, videoDuration = 3, audioDuration = 3) {
  const ffprobe = path.join(directory, "ffprobe-mock");
  const ffmpeg = path.join(directory, "ffmpeg-mock");
  await writeFile(ffprobe, '#!/bin/sh\nprintf \'%s\' \'{"format":{"duration":"3"},"streams":[{"codec_type":"video","codec_name":"h264","width":1280,"height":720,"avg_frame_rate":"24/1","duration":"' + videoDuration + '"},{"codec_type":"audio","codec_name":"mp3","sample_rate":"44100","channels":2,"duration":"' + audioDuration + '"}]}\'\n');
  await writeFile(ffmpeg, '#!/bin/sh\necho "mean_volume: '+mean+' dB" >&2\necho "max_volume: '+peak+' dB" >&2\necho "lavfi.signalstats.YLOW=20.0" >&2\necho "lavfi.signalstats.YHIGH=220.0" >&2\necho "lavfi.signalstats.YAVG=120.0" >&2\n');
  await chmod(ffprobe, 0o755);
  await chmod(ffmpeg, 0o755);
  return { ffprobe, ffmpeg };
}

test("media QA reports audio loudness and passes a valid audible preview", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    const result = await inspectMediaFile({ file: path.join(directory, "preview.mp4"), expected: { width: 1280, height: 720, fps: 24 }, ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.status, "pass");
    assert.equal(result.audio.meanVolumeDb, -24);
    assert.equal(result.audio.peakDb, -1);
    assert.equal(result.diagnostics.visualLuminance.mean, 120);
    assert.equal(result.diagnostics.visualContrast.mean, 200);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("media QA rejects an all-silent audio stream", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-silent-"));
  try {
    const commands = await createQaCommands(directory, "-Infinity", "-Infinity");
    const result = await inspectMediaFile({ file: path.join(directory, "silent.mp4"), ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.status, "fail");
    assert.equal(result.checks.find(item => item.name === "audio_level").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("media QA rejects audio that exceeds the clipping ceiling", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-clipping-"));
  try {
    const commands = await createQaCommands(directory, "-12.0", "-0.02");
    const result = await inspectMediaFile({ file: path.join(directory, "clipped.mp4"), ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.status, "fail");
    assert.equal(result.checks.find(item => item.name === "audio_clipping").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("media QA rejects an audio stream with inaudible average level", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-quiet-"));
  try {
    const commands = await createQaCommands(directory, "-70.0", "-20.0");
    const result = await inspectMediaFile({ file: path.join(directory, "quiet.mp4"), ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.status, "fail");
    assert.equal(result.checks.find(item => item.name === "audio_level").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("media QA rejects output whose container duration differs from the requested duration", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-duration-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    const result = await inspectMediaFile({
      file: path.join(directory, "short.mp4"),
      expected: { durationSeconds: 5, durationToleranceSeconds: 0.1 },
      ffprobeBin: commands.ffprobe,
      ffmpegBin: commands.ffmpeg
    });
    assert.equal(result.checks.find(item => item.name === "expected_duration").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("media QA rejects materially misaligned video and audio stream durations", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-streams-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0", "3", "1.5");
    const result = await inspectMediaFile({
      file: path.join(directory, "misaligned.mp4"),
      ffprobeBin: commands.ffprobe,
      ffmpegBin: commands.ffmpeg
    });
    assert.equal(result.checks.find(item => item.name === "stream_duration_alignment").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("media QA rejects an excessive continuous silent gap when a silence budget is configured", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-silence-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    await writeFile(commands.ffmpeg, '#!/bin/sh\necho "mean_volume: -24.0 dB" >&2\necho "max_volume: -1.0 dB" >&2\necho "silence_start: 1.0" >&2\necho "silence_end: 10.0 | silence_duration: 9.0" >&2\n');
    const result = await inspectMediaFile({ file: path.join(directory, "silent-gap.mp4"), expected: { maxSilenceSeconds: 8 }, ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.status, "fail");
    assert.equal(result.audio.maxSilenceSeconds, 9);
    assert.equal(result.checks.find(item => item.name === "long_audio_silence").status, "fail");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("media QA keeps intentional silence optional when no silence budget is configured", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-optional-silence-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    await writeFile(commands.ffmpeg, '#!/bin/sh\necho "mean_volume: -24.0 dB" >&2\necho "max_volume: -1.0 dB" >&2\necho "silence_end: 10.0 | silence_duration: 9.0" >&2\n');
    const result = await inspectMediaFile({ file: path.join(directory, "intentional-silence.mp4"), ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.status, "pass");
    assert.equal(result.checks.some(item => item.name === "long_audio_silence"), false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("media QA returns timestamped black, freeze and silence diagnostics with configurable limits", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-diagnostics-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    await writeFile(commands.ffmpeg, '#!/bin/sh\\necho "black_start: 1.000 black_end: 2.250 black_duration: 1.250" >&2\\necho "freeze_start: 4.000" >&2\\necho "freeze_end: 7.500 | freeze_duration: 3.500" >&2\\necho "silence_start: 8.000" >&2\\necho "silence_end: 10.000 | silence_duration: 2.000" >&2\\necho "mean_volume: -24.0 dB" >&2\\necho "max_volume: -1.0 dB" >&2\\n');
    const result = await inspectMediaFile({
      file: path.join(directory, "diagnostics.mp4"),
      expected: { blackMinSeconds: 1.2, frozenMinSeconds: 3.2, silenceMinSeconds: 1, maxBlackSegments: 0, maxFrozenSegments: 0, maxSilenceSeconds: 1 },
      ffprobeBin: commands.ffprobe,
      ffmpegBin: commands.ffmpeg
    });
    assert.equal(result.diagnostics.blackSegments[0].startSeconds, 1);
    assert.equal(result.diagnostics.blackSegments[0].durationSeconds, 1.25);
    assert.equal(result.diagnostics.frozenSegments[0].durationSeconds, 3.5);
    assert.equal(result.diagnostics.silenceSegments[0].durationSeconds, 2);
    assert.equal(result.checks.find(item => item.name === "black_frames").status, "fail");
    assert.equal(result.checks.find(item => item.name === "frozen_frames").status, "fail");
    assert.equal(result.checks.find(item => item.name === "long_audio_silence").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("media QA detects audio/video stream start-time drift", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-sync-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    let source = await readFile(commands.ffprobe, "utf8");
    source = source.replace('"avg_frame_rate":"24/1","duration":"3"', '"avg_frame_rate":"24/1","duration":"3","start_time":"0.0"');
    source = source.replace('"sample_rate":"44100","channels":2,"duration":"3"', '"sample_rate":"44100","channels":2,"duration":"3","start_time":"0.4"');
    await writeFile(commands.ffprobe, source);
    const result = await inspectMediaFile({ file: path.join(directory, "drift.mp4"), ffprobeBin: commands.ffprobe, ffmpegBin: commands.ffmpeg });
    assert.equal(result.checks.find(item => item.name === "stream_start_alignment").status, "fail");
  } finally { await rm(directory, { recursive: true, force: true }); }
});


test("media QA reports one-second audio RMS windows and enforces optional quiet-window budgets", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-rms-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    const original = await readFile(commands.ffmpeg, "utf8");
    await writeFile(commands.ffmpeg, original + '\necho "lavfi.astats.Overall.RMS_level=-22.0" >&2\\necho "lavfi.astats.Overall.RMS_level=-68.0" >&2\\n');
    const result = await inspectMediaFile({
      file: path.join(directory, "rms.mp4"),
      expected: { minAudioWindowRmsDb: -55, maxQuietAudioWindows: 0 },
      ffprobeBin: commands.ffprobe,
      ffmpegBin: commands.ffmpeg
    });
    assert.equal(result.diagnostics.audioWindowStats.sampleCount, 2);
    assert.equal(result.diagnostics.audioWindowStats.quietWindowCount, 1);
    assert.equal(result.diagnostics.audioWindowStats.longestQuietRunWindows, 1);
    assert.deepEqual(result.diagnostics.audioWindowStats.quietWindows, [{ timeSeconds: 1, rmsDb: -68 }]);
    assert.equal(result.checks.find(item => item.name === "quiet_audio_windows").status, "fail");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("media QA leaves per-window quiet budget optional for intentional pauses", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-rms-optional-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    const original = await readFile(commands.ffmpeg, "utf8");
    await writeFile(commands.ffmpeg, original + '\necho "lavfi.astats.Overall.RMS_level=-22.0" >&2\\necho "lavfi.astats.Overall.RMS_level=-68.0" >&2\\n');
    const result = await inspectMediaFile({
      file: path.join(directory, "rms-optional.mp4"),
      ffprobeBin: commands.ffprobe,
      ffmpegBin: commands.ffmpeg
    });
    assert.equal(result.status, "pass");
    assert.equal(result.checks.some(item => item.name === "quiet_audio_windows"), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("media QA reports EBU R128 integrated loudness, loudness range and true peak diagnostics", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "klassyfic-media-qa-loudness-"));
  try {
    const commands = await createQaCommands(directory, "-24.0", "-1.0");
    const original = await readFile(commands.ffmpeg, "utf8");
    await writeFile(commands.ffmpeg, original + '\necho "I: -18.5 LUFS" >&2\\necho "LRA: 6.2 LU" >&2\\necho "Peak: -1.3 dBFS" >&2\\n');
    const result = await inspectMediaFile({
      file: path.join(directory, "loudness.mp4"),
      ffprobeBin: commands.ffprobe,
      ffmpegBin: commands.ffmpeg
    });
    assert.deepEqual(result.diagnostics.loudnessStats, {
      integratedLufs: -18.5,
      loudnessRangeLu: 6.2,
      truePeakDbfs: -1.3
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("media QA rejects sustained consecutive quiet-window dropouts", async () => {
 const directory=await mkdtemp(path.join(tmpdir(),"klassyfic-media-qa-rms-run-"));
 try{
  const commands=await createQaCommands(directory,"-24.0","-1.0");
  const original=await readFile(commands.ffmpeg,"utf8");
  await writeFile(commands.ffmpeg,original+'\necho "frame:0 pts_time:0.000" >&2\\necho "lavfi.astats.Overall.RMS_level=-22.0" >&2\\necho "frame:1 pts_time:1.000" >&2\\necho "lavfi.astats.Overall.RMS_level=-68.0" >&2\\necho "frame:2 pts_time:2.000" >&2\\necho "lavfi.astats.Overall.RMS_level=-70.0" >&2\\n');
  const result=await inspectMediaFile({file:path.join(directory,"dropout.mp4"),expected:{minAudioWindowRmsDb:-55,maxConsecutiveQuietAudioWindows:1},ffprobeBin:commands.ffprobe,ffmpegBin:commands.ffmpeg});
  assert.equal(result.diagnostics.audioWindowStats.longestQuietRunWindows,2);
  assert.equal(result.diagnostics.audioWindowStats.quietWindows[0].timeSeconds,1);
  assert.equal(result.checks.find(item=>item.name==="consecutive_quiet_audio_windows").status,"fail");
 }finally{await rm(directory,{recursive:true,force:true});}
});


test("media QA enforces optional EBU true-peak and integrated loudness bounds", async () => {
 const directory=await mkdtemp(path.join(tmpdir(),"klassyfic-media-qa-ebur128-gates-"));
 try{
  const commands=await createQaCommands(directory,"-24.0","-1.0");
  const original=await readFile(commands.ffmpeg,"utf8");
  await writeFile(commands.ffmpeg,original+'\necho "I: -18.5 LUFS" >&2\\necho "LRA: 6.2 LU" >&2\\necho "Peak: -0.4 dBFS" >&2\\n');
  const result=await inspectMediaFile({file:path.join(directory,"loudness-gated.mp4"),expected:{maxTruePeakDbfs:-1,minIntegratedLufs:-20,maxIntegratedLufs:-16},ffprobeBin:commands.ffprobe,ffmpegBin:commands.ffmpeg});
  assert.equal(result.checks.find(item=>item.name==="true_peak_ceiling").status,"fail");
  assert.equal(result.checks.find(item=>item.name==="integrated_loudness_min").status,"pass");
  assert.equal(result.checks.find(item=>item.name==="integrated_loudness_max").status,"fail");
 }finally{await rm(directory,{recursive:true,force:true});}
});

test("media QA leaves EBU loudness gates disabled unless configured", async () => {
 const directory=await mkdtemp(path.join(tmpdir(),"klassyfic-media-qa-ebur128-optional-"));
 try{
  const commands=await createQaCommands(directory,"-24.0","-1.0");
  const result=await inspectMediaFile({file:path.join(directory,"optional.mp4"),ffprobeBin:commands.ffprobe,ffmpegBin:commands.ffmpeg});
  assert.equal(result.checks.some(item=>["true_peak_ceiling","integrated_loudness_min","integrated_loudness_max"].includes(item.name)),false);
 }finally{await rm(directory,{recursive:true,force:true});}
});


test("media QA evaluates a true-peak gate when integrated LUFS is unavailable", async () => {
 const directory=await mkdtemp(path.join(tmpdir(),"klassyfic-media-qa-peak-only-"));
 try{
  const commands=await createQaCommands(directory,"-24.0","-1.0");
  const original=await readFile(commands.ffmpeg,"utf8");
  await writeFile(commands.ffmpeg,original+'\necho "Peak: -1.4 dBFS" >&2\n');
  const result=await inspectMediaFile({file:path.join(directory,"peak-only.mp4"),expected:{maxTruePeakDbfs:-1},ffprobeBin:commands.ffprobe,ffmpegBin:commands.ffmpeg});
  assert.deepEqual(result.diagnostics.loudnessStats,{integratedLufs:null,loudnessRangeLu:null,truePeakDbfs:-1.4});
  assert.equal(result.checks.find(item=>item.name==="true_peak_ceiling").status,"fail");
 }finally{await rm(directory,{recursive:true,force:true});}
});

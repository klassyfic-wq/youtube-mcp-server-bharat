const FPS = 30;
const MAX_SCENE_SECONDS = 60;
const THEMES = {
  "baby-sunrise": { background: "0x172b4d", primary: "0xffc857", secondary: "0xffe6a7", label: "A new day begins" },
  "mother-baby": { background: "0x382c50", primary: "0xf4a6a6", secondary: "0xffd6a5", label: "Safe in mother's arms" },
  "flower-garden": { background: "0x174b42", primary: "0xff91af", secondary: "0xffd166", label: "A garden full of wonder" },
  "moon-clouds": { background: "0x17213d", primary: "0xb8c7ff", secondary: "0xf7e7a1", label: "A gentle moonlit lullaby" },
  "sleeping-baby-rainbow": { background: "0x34294d", primary: "0xffb6c1", secondary: "0x9be7ff", label: "Dream beneath the rainbow" },
  "generic": { background: "0x20304a", primary: "0x79d6c5", secondary: "0xffd166", label: "Klassyfic" }
};

function safeTextPath(file) {
  return String(file).replaceAll("\\", "/").replaceAll(":", "\\:").replaceAll("'", "\\'");
}

export function resolveProgrammaticTheme(value) {
  return THEMES[value] ? value : "generic";
}

export function resolveCaptionLanguage(value = "Marathi") {
  const language = String(value).trim().toLowerCase();
  if (/^(mr|marathi)([-_]|$)/.test(language)) return "Marathi";
  if (/^(hi|hindi)([-_]|$)/.test(language)) return "Hindi";
  if (/^(en|english)([-_]|$)/.test(language)) return "English";
  throw new Error("Programmatic captions support Marathi, Hindi, or English. Choose a supported language.");
}

export function programmaticFontFamily(language = "Marathi") {
  return resolveCaptionLanguage(language) === "English" ? "Noto Sans" : "Noto Sans Devanagari";
}

export function programmaticFontPath(language = "Marathi") {
  return resolveCaptionLanguage(language) === "English"
    ? "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
    : "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf";
}

export function buildProgrammaticSceneFilter({ width, height, durationSeconds, sceneNumber = 1, theme = "generic", textFile, language = "Marathi" }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || width > 4096 || height > 4096) throw new Error("Video dimensions must be integers between 2 and 4096.");
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > MAX_SCENE_SECONDS) throw new Error("Programmatic scene duration must be greater than 0 and no more than 60 seconds.");
  if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 60) throw new Error("Scene number must be between 1 and 60.");
  const palette = THEMES[resolveProgrammaticTheme(theme)];
  // drawbox expressions in FFmpeg 5.1 do not expose the drawtext-style
  // w/h variables in every expression position. Resolve geometry in JS so
  // Cloud Run's Debian FFmpeg receives plain numeric pixel values.
  const px = (fraction, dimension) => Math.max(1, Math.round(fraction * dimension));
  const filters = [
    `drawbox=x=${px(0.08, width)}:y=${px(0.16, height)}:w=${px(0.14, width)}:h=${px(0.14, height)}:color=${palette.primary}@0.88:t=fill`,
    `drawbox=x=${px(0.72, width)}:y=${px(0.58, height)}:w=${px(0.09, width)}:h=${px(0.09, width)}:color=${palette.secondary}@0.82:t=fill`,
    `drawbox=x=${px(0.38 + (sceneNumber % 4) * 0.02, width)}:y=${px(0.78, height)}:w=${px(0.045, width)}:h=${px(0.045, width)}:color=white@0.72:t=fill`,
    `drawbox=x=${px(0.28, width)}:y=${px(0.34, height)}:w=${px(0.035, width)}:h=${px(0.035, width)}:color=${palette.secondary}@0.8:t=fill`
  ];
  if (textFile) filters.push(`drawtext=fontfile=${programmaticFontPath(language)}:textfile=${safeTextPath(textFile)}:fontcolor=white:fontsize=h*0.055:box=1:boxcolor=black@0.28:boxborderw=24:x=(w-text_w)/2:y=h*0.68-text_h/2`);
  filters.push(`zoompan=z='1+0.02*sin(on/45)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${FPS}`, "format=yuv420p", "setsar=1");
  return filters.join(",");
}

export function programmaticAudioFilename(sceneIndex) {
  if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex >= 60) throw new Error("Programmatic audio scene index must be an integer between 0 and 59.");
  return `scene-${sceneIndex}.audio.mp3`;
}

export function buildSilentAudioArgs({ durationSeconds, outputPath }) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 3600 || typeof outputPath !== "string" || !outputPath) {
    throw new Error("Silent audio requires a valid duration and output path.");
  }
  return ["-y", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", "-t", String(durationSeconds), "-c:a", "libmp3lame", "-b:a", "192k", outputPath];
}

export function buildProgrammaticAudioArgs({ durationSeconds, outputPath }) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 3600 || typeof outputPath !== "string" || !outputPath) throw new Error("Programmatic audio requires a valid duration and output path.");
  const expression = "0.035*sin(2*PI*220*t)+0.022*sin(2*PI*277.18*t)+0.018*sin(2*PI*329.63*t)+0.008*sin(2*PI*440*t)";
  return ["-y", "-f", "lavfi", "-i", `aevalsrc=${expression}:s=48000:d=${durationSeconds}`, "-af", "afade=t=in:st=0:d=0.8,afade=t=out:st=" + Math.max(0, durationSeconds - 1).toFixed(3) + ":d=1", "-c:a", "libmp3lame", "-q:a", "5", outputPath];
}

export function buildProgrammaticAudioMixArgs({ durationSeconds, narrationPath, musicPath, outputPath }) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 3600 || !narrationPath || !musicPath || !outputPath) {
    throw new Error("Programmatic audio mixing requires a valid duration and input/output paths.");
  }
  return ["-y", "-i", narrationPath, "-stream_loop", "-1", "-i", musicPath, "-filter_complex",
    "[0:a]aresample=48000,volume=1.0[narration];[1:a]aresample=48000,volume=0.14[music];[narration][music]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]",
    "-map", "[aout]", "-t", String(durationSeconds), "-c:a", "aac", "-b:a", "192k", "-ar", "48000", outputPath];
}

export function buildProgrammaticVideoArgs({ width, height, durationSeconds, theme = "generic", sceneNumber = 1, textFile, audioPath, outputPath, language = "Marathi" }) {
  if (!audioPath || !outputPath) throw new Error("Programmatic video requires audio and output paths.");
  const palette = THEMES[resolveProgrammaticTheme(theme)];
  const filter = buildProgrammaticSceneFilter({ width, height, durationSeconds, sceneNumber, theme, textFile, language });
  return ["-y", "-f", "lavfi", "-i", `color=c=${palette.background}:s=${width}x${height}:r=${FPS}:d=${durationSeconds}`, "-i", audioPath, "-vf", filter, "-af", `apad,atrim=duration=${durationSeconds}`, "-t", String(durationSeconds), "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", "-shortest", outputPath];
}

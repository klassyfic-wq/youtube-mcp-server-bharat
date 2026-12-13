const DEFAULTS = Object.freeze({ width: 1920, height: 1080, fps: 30 });

function finite(value, fallback) { return Number.isFinite(value) ? value : fallback; }
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
function esc(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
}

export function resolvePaperCutAction(value = "idle") {
  return ["idle", "wave", "talk", "walk", "jump"].includes(value) ? value : "idle";
}

export function renderPaperCutHanumanFrame(options = {}) {
  const width = finite(options.width, DEFAULTS.width);
  const height = finite(options.height, DEFAULTS.height);
  const time = clamp(finite(options.timeSeconds, 0), 0, 3600);
  const action = resolvePaperCutAction(options.action);
  const expression = ["happy", "surprised", "thinking", "sad", "angry"].includes(options.expression) ? options.expression : "happy";
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 3840 || height > 2160) {
    throw new Error("Paper-cut frame dimensions must be integers within 320x180 and 3840x2160.");
  }
  const phase = time * Math.PI * 2;
  const bob = action === "jump" ? -Math.abs(Math.sin(phase * 1.5)) * 72 : action === "walk" ? Math.abs(Math.sin(phase * 2)) * -18 : Math.sin(phase * 1.2) * 5;
  const wave = action === "wave" ? Math.sin(phase * 2.2) * 24 : action === "talk" ? Math.sin(phase * 4) * 5 : 0;
  const tail = Math.sin(phase * 1.1) * 13;
  const eyeBlink = Math.pow(Math.max(0, Math.sin(phase * 0.5)), 24);
  const eyeHeight = Math.max(2, 34 * (1 - eyeBlink * 0.94));
  const pupilHeight = Math.max(1, 22 * (1 - eyeBlink * 0.94));
  const talkingMouthHeight = 4 + Math.abs(Math.sin(phase * 4)) * 18;
  const leftArm = action === "wave" ? -52 + wave : action === "talk" ? -18 + wave : action === "walk" ? Math.sin(phase * 2) * 24 : -8;
  const rightArm = action === "walk" ? -Math.sin(phase * 2) * 24 : action === "jump" ? -62 : 18;
  const mouth = action === "talk" ? '<ellipse cx="0" cy="0" rx="19" ry="' + talkingMouthHeight + '" fill="#7b1822" stroke="#5e1720" stroke-width="4"/>' : expression === "surprised" ? '<ellipse cx="0" cy="0" rx="15" ry="21" fill="#7b1822"/>' :
    expression === "sad" ? '<path d="M-24 10 Q0 -12 24 10" fill="none" stroke="#7b1822" stroke-width="9" stroke-linecap="round"/>' :
    expression === "angry" ? '<path d="M-24 12 Q0 -5 24 12" fill="none" stroke="#7b1822" stroke-width="9" stroke-linecap="round"/>' :
    expression === "thinking" ? '<path d="M-18 5 Q0 -2 18 5" fill="none" stroke="#7b1822" stroke-width="8" stroke-linecap="round"/>' :
    '<path d="M-28 -3 Q0 37 28 -3 Q0 12 -28 -3" fill="#a51f32" stroke="#7b1822" stroke-width="5"/><path d="M-18 1 Q0 17 18 1" fill="none" stroke="#fff4df" stroke-width="4"/>';
  const brows = expression === "angry"
    ? '<path d="M-70 -65 L-28 -51 M28 -51 L70 -65" stroke="#59301f" stroke-width="10" stroke-linecap="round"/>'
    : '<path d="M-70 -57 Q-48 -70 -28 -57 M28 -57 Q48 -70 70 -57" stroke="#59301f" stroke-width="9" fill="none" stroke-linecap="round"/>';

  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 1920 1080" role="img" aria-label="Paper cut Bal Hanuman animation frame">' +
'<defs><filter id="paperShadow" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="7"/><feOffset dx="5" dy="9"/><feComponentTransfer><feFuncA type="linear" slope=".28"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter><linearGradient id="skin" x2="0" y2="1"><stop stop-color="#ffd18b"/><stop offset="1" stop-color="#f2a64d"/></linearGradient><linearGradient id="cloth" x2="0" y2="1"><stop stop-color="#ff6844"/><stop offset="1" stop-color="#c92f24"/></linearGradient></defs>' +
'<rect width="1920" height="1080" fill="#72c8ed"/><circle cx="1510" cy="210" r="118" fill="#ffe9a6" opacity=".9"/><path d="M0 760 Q250 650 500 760 T1000 750 T1500 750 T1920 720 V1080 H0Z" fill="#8acb72"/><path d="M0 890 Q420 820 800 900 T1600 870 T1920 900 V1080 H0Z" fill="#62a95c"/>' +
'<g filter="url(#paperShadow)" transform="translate(960 ' + (570 + bob) + ')"><ellipse cx="0" cy="390" rx="235" ry="34" fill="#315b50" opacity=".25"/>' +
'<g transform="translate(-120 305) rotate(' + (action === "walk" ? Math.sin(phase * 2) * 22 : action === "jump" ? -20 : 0) + ')"><path d="M-34 -20 Q-72 55 -58 115 L-8 115 Q8 40 15 -20Z" fill="#e9a04d" stroke="#c77c3b" stroke-width="7"/><path d="M-62 100 Q-82 138 -130 144 Q-149 147 -151 132 Q-150 118 -122 112 L-72 75Z" fill="#f7b968" stroke="#c77c3b" stroke-width="7"/></g>' +
'<g transform="translate(118 305) rotate(' + (action === "walk" ? -Math.sin(phase * 2) * 22 : action === "jump" ? 20 : 0) + ')"><path d="M-18 -20 Q10 55 18 115 L68 115 Q70 40 40 -20Z" fill="#e9a04d" stroke="#c77c3b" stroke-width="7"/><path d="M15 105 Q35 137 90 144 Q111 147 112 131 Q110 118 83 112 L24 75Z" fill="#f7b968" stroke="#c77c3b" stroke-width="7"/></g>' +
'<path d="M-150 20 Q-190 125 -128 215 Q0 275 128 215 Q190 125 150 20Z" fill="url(#skin)" stroke="#c77c3b" stroke-width="8"/><path d="M-150 120 Q0 167 150 120 L125 245 Q0 290 -125 245Z" fill="url(#cloth)" stroke="#a92d27" stroke-width="8"/><path d="M-105 120 L-20 160 L-80 265 L-132 235Z M105 120 L20 160 L80 265 L132 235Z" fill="#ff8a4c" stroke="#b92c25" stroke-width="6"/><circle cx="0" cy="175" r="30" fill="#f8c64f" stroke="#bd872d" stroke-width="7"/>' +
'<path d="M-125 70 Q-225 -10 -235 75 Q-245 135 -180 150" stroke="#8b492a" stroke-width="38" fill="none" stroke-linecap="round"/><path d="M-125 70 Q-225 -10 -235 75 Q-245 135 -180 150" stroke="#b96a3b" stroke-width="23" fill="none" stroke-linecap="round"/>' +
'<g transform="translate(-138 52) rotate(' + leftArm + ')"><path d="M0 0 Q-58 28 -72 95" stroke="#e9a04d" stroke-width="48" fill="none" stroke-linecap="round"/><path d="M-72 95 Q-85 120 -70 137 Q-50 150 -36 126 L-48 96Z" fill="#f7b968" stroke="#c77c3b" stroke-width="7"/></g>' +
'<g transform="translate(138 52) rotate(' + rightArm + ')"><path d="M0 0 Q58 28 72 95" stroke="#e9a04d" stroke-width="48" fill="none" stroke-linecap="round"/><path d="M72 95 Q85 120 70 137 Q50 150 36 126 L48 96Z" fill="#f7b968" stroke="#c77c3b" stroke-width="7"/></g>' +
'<g transform="translate(215 110) rotate(-12)"><path d="M0 0 L0 -210" stroke="#d58b25" stroke-width="20" stroke-linecap="round"/><path d="M0 -260 Q-48 -225 -38 -185 Q0 -145 38 -185 Q48 -225 0 -260Z" fill="#f8bd35" stroke="#bd8122" stroke-width="9"/></g>' +
'<path d="M-120 -110 Q-150 -215 -62 -260 Q0 -293 62 -260 Q150 -215 120 -110 Q85 -15 0 0 Q-85 -15 -120 -110Z" fill="#8c4b2b" stroke="#63331f" stroke-width="9"/><path d="M-102 -190 Q-55 -260 0 -220 Q55 -260 102 -190 Q70 -165 45 -170 Q0 -150 -45 -170 Q-70 -165 -102 -190Z" fill="#a95e34"/><circle cx="0" cy="-275" r="48" fill="#8c4b2b" stroke="#63331f" stroke-width="8"/>' +
'<ellipse cx="-122" cy="-120" rx="27" ry="43" fill="#f5b66b" stroke="#c77c3b" stroke-width="7"/><ellipse cx="122" cy="-120" rx="27" ry="43" fill="#f5b66b" stroke="#c77c3b" stroke-width="7"/><ellipse cx="-49" cy="-120" rx="25" ry="' + eyeHeight + '" fill="#fffaf0"/><ellipse cx="49" cy="-120" rx="25" ry="' + eyeHeight + '" fill="#fffaf0"/><ellipse cx="-49" cy="-118" rx="13" ry="' + pupilHeight + '" fill="#3b241c"/><ellipse cx="49" cy="-118" rx="13" ry="' + pupilHeight + '" fill="#3b241c"/><circle cx="-53" cy="-127" r="6" fill="white"/><circle cx="45" cy="-127" r="6" fill="white"/>' + brows +
'<path d="M0 -85 L-14 -58 Q0 -44 14 -58Z" fill="#e99757"/><g transform="translate(0 -24)">' + mouth + '</g><path d="M-13 -175 Q-20 -202 0 -213 Q20 -202 13 -175" fill="none" stroke="#d42e35" stroke-width="13" stroke-linecap="round"/><path d="M0 -211 L0 -171" stroke="#d42e35" stroke-width="10" stroke-linecap="round"/>' +
'<path d="M-125 20 Q-225 -62 -235 18 Q-245 78 -180 93" transform="translate(0 ' + tail + ')" stroke="#8b492a" stroke-width="34" fill="none" stroke-linecap="round"/>' +
'</g><text x="960" y="95" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="42" font-weight="700" fill="#fff8e8">' + esc(options.title || "Bal Hanuman • Paper Cut 2D") + '</text></svg>';
}

export function buildPaperCutFrameSequence({ durationSeconds, fps = DEFAULTS.fps, width = DEFAULTS.width, height = DEFAULTS.height, action = "idle", expression = "happy", title = "Bal Hanuman" }) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) throw new Error("Paper-cut demo duration must be greater than 0 and no more than 30 seconds.");
  if (!Number.isInteger(fps) || fps < 12 || fps > 60) throw new Error("Paper-cut frame rate must be between 12 and 60 FPS.");
  const count = Math.ceil(durationSeconds * fps);
  return Array.from({ length: count }, (_, index) => renderPaperCutHanumanFrame({ timeSeconds: index / fps, width, height, action, expression, title }));
}

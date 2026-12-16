function xml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" })[c]);
}

const actions = new Set(["idle", "wave", "talk", "walk", "jump"]);
const expressions = new Set(["happy", "surprised", "thinking", "sad", "angry"]);

export function renderStoryPaperCutFrame({
  width = 1920, height = 1080, timeSeconds = 0, action = "idle",
  expression = "happy", title = "A little story", characterName = "Story Hero"
} = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 3840 || height > 2160) {
    throw new Error("Story Paper Cut frame dimensions are invalid.");
  }
  if (!Number.isFinite(timeSeconds) || timeSeconds < 0 || timeSeconds > 3600) throw new Error("Story Paper Cut time is invalid.");
  action = actions.has(action) ? action : "idle";
  expression = expressions.has(expression) ? expression : "happy";

  const t = timeSeconds;
  const p = t * Math.PI * 2;
  const walk = action === "walk" ? Math.sin(p * 1.15) : 0;
  const jump = action === "jump" ? -Math.max(0, Math.sin(p * 1.25)) * 105 : 0;
  const bob = jump + (action === "walk" ? -Math.abs(walk) * 20 : Math.sin(p * 1.1) * 7);
  const heroX = action === "walk" ? 900 + Math.sin(t * 1.15) * 175 : 960;
  const leftArm = action === "wave" ? -62 + Math.sin(p * 2) * 34 : action === "talk" ? -26 + Math.sin(p * 3.5) * 14 : walk * 32 - 12;
  const rightArm = action === "walk" ? -walk * 30 : action === "jump" ? -58 : 22 + Math.sin(p) * 5;
  const blink = Math.pow(Math.max(0, Math.sin(p * .38 + .7)), 30);
  const eyeH = Math.max(3, 23 * (1 - blink * .96));
  const mouth = action === "talk"
    ? `<ellipse cx="0" cy="0" rx="17" ry="${5 + Math.abs(Math.sin(p * 3.5)) * 17}" fill="#743344"/>`
    : expression === "surprised" ? '<ellipse cx="0" cy="0" rx="13" ry="18" fill="#743344"/>'
    : expression === "sad" ? '<path d="M-19 8 Q0 -8 19 8" fill="none" stroke="#743344" stroke-width="7" stroke-linecap="round"/>'
    : '<path d="M-20 -2 Q0 22 20 -2 Q0 10 -20 -2Z" fill="#a83e50" stroke="#743344" stroke-width="3"/>';

  const cloudX = (t * 28) % 2300 - 220;
  const birdX = 150 + ((t * 115) % 1750);
  const birdY = 280 + Math.sin(t * 2.1) * 32;
  const butterflyX = 1420 + Math.sin(t * 1.7) * 115;
  const butterflyY = 640 + Math.cos(t * 2.2) * 36;
  const tailAngle = Math.sin(p * 1.3) * 16;
  const flowerTilt = Math.sin(p * 1.7) * 8;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1920 1080" role="img" aria-label="Animated paper cut story with ${xml(characterName)}">
  <defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#72c9ed"/><stop offset=".72" stop-color="#c8edf0"/><stop offset="1" stop-color="#f8e8c7"/></linearGradient>
    <linearGradient id="sun" x2=".2" y2="1"><stop stop-color="#fff4b7"/><stop offset="1" stop-color="#ffc76b"/></linearGradient>
    <linearGradient id="foxBody" x2="0" y2="1"><stop stop-color="#ffad58"/><stop offset="1" stop-color="#e8753f"/></linearGradient>
    <linearGradient id="cream" x2="0" y2="1"><stop stop-color="#fff0d2"/><stop offset="1" stop-color="#f6d6a8"/></linearGradient>
    <filter id="paperShadow" x="-40%" y="-40%" width="190%" height="200%"><feGaussianBlur in="SourceAlpha" stdDeviation="7"/><feOffset dx="5" dy="10"/><feComponentTransfer><feFuncA type="linear" slope=".27"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <circle cx="1530" cy="190" r="125" fill="#ffe7a0" opacity=".28" filter="url(#soft)"/>
  <circle cx="1530" cy="190" r="88" fill="url(#sun)"/>
  <g fill="#fff9ec" opacity=".92" transform="translate(${cloudX} 0)">
    <path d="M150 230 C115 230 105 190 135 174 C142 125 205 116 230 154 C270 125 325 150 321 193 C357 205 344 238 310 238Z"/>
    <path d="M760 145 C725 145 715 105 745 89 C752 40 815 31 840 69 C880 40 935 65 931 108 C967 120 954 153 920 153Z"/>
    <path d="M1370 350 C1335 350 1325 310 1355 294 C1362 245 1425 236 1450 274 C1490 245 1545 270 1541 313 C1577 325 1564 358 1530 358Z"/>
  </g>
  <path d="M0 690 Q210 565 420 680 T850 660 T1300 660 T1920 625 V1080 H0Z" fill="#b8df9b"/>
  <path d="M0 790 Q260 660 520 785 T1050 755 T1580 755 T1920 720 V1080 H0Z" fill="#83c77e"/>
  <path d="M0 900 Q310 815 620 900 T1240 885 T1920 865 V1080 H0Z" fill="#559d68"/>
  <g filter="url(#paperShadow)">
    <g transform="translate(235 570)"><rect x="-18" y="105" width="38" height="260" rx="15" fill="#8c573d"/><circle cx="0" cy="65" r="105" fill="#4f9b68"/><circle cx="-65" cy="5" r="65" fill="#65b879"/><circle cx="62" cy="12" r="70" fill="#75c77e"/><circle cx="10" cy="-40" r="62" fill="#82ce83"/></g>
    <g transform="translate(1690 600)"><rect x="-18" y="100" width="38" height="250" rx="15" fill="#8c573d"/><circle cx="0" cy="55" r="110" fill="#4d9865"/><circle cx="-68" cy="-5" r="66" fill="#70bd79"/><circle cx="65" cy="0" r="72" fill="#65b879"/><circle cx="0" cy="-48" r="62" fill="#83ce83"/></g>
  </g>
  <g transform="translate(${birdX} ${birdY})" fill="none" stroke="#fff8e8" stroke-width="9" stroke-linecap="round">
    <path d="M-35 8 Q-18 -22 0 5 Q18 -22 35 8" />
  </g>
  <g transform="translate(${butterflyX} ${butterflyY}) rotate(${Math.sin(p)*18})" filter="url(#paperShadow)">
    <ellipse cx="-15" cy="-8" rx="16" ry="23" fill="#f18fb2" transform="rotate(-25 -15 -8)"/>
    <ellipse cx="15" cy="-8" rx="16" ry="23" fill="#f6b6c9" transform="rotate(25 15 -8)"/>
    <ellipse cx="-12" cy="16" rx="11" ry="15" fill="#f5a1bc"/><ellipse cx="12" cy="16" rx="11" ry="15" fill="#ffd0d8"/>
    <path d="M0 -18 L0 27" stroke="#573c48" stroke-width="5" stroke-linecap="round"/>
    <path d="M0 -18 Q-13 -36 -18 -30 M0 -18 Q13 -36 18 -30" fill="none" stroke="#573c48" stroke-width="3"/>
  </g>
  <g filter="url(#paperShadow)" transform="translate(${heroX} ${600 + bob})">
    <ellipse cx="0" cy="365" rx="230" ry="34" fill="#244e45" opacity=".25"/>
    <!-- fluffy fox tail -->
    <g transform="translate(145 195) rotate(${tailAngle})">
      <path d="M0 0 Q125 -55 180 32 Q220 105 152 145 Q104 164 78 113 Q118 105 120 70 Q82 38 0 75Z" fill="#e97743" stroke="#b94f34" stroke-width="8"/>
      <path d="M118 94 Q153 102 152 145 Q104 164 78 113Z" fill="#fff0d2"/>
    </g>
    <!-- legs with clear alternating walk cycle -->
    <g transform="translate(-78 240) rotate(${walk * 24})"><path d="M-28 0 Q-42 75 -35 137" fill="none" stroke="#d96e3e" stroke-width="48" stroke-linecap="round"/><ellipse cx="-34" cy="145" rx="45" ry="23" fill="#5a3d37"/></g>
    <g transform="translate(78 240) rotate(${-walk * 24})"><path d="M28 0 Q42 75 35 137" fill="none" stroke="#e98649" stroke-width="48" stroke-linecap="round"/><ellipse cx="34" cy="145" rx="45" ry="23" fill="#5a3d37"/></g>
    <!-- body -->
    <path d="M-145 -8 Q-185 85 -140 250 Q0 300 140 250 Q185 85 145 -8 Q0 -70 -145 -8Z" fill="url(#foxBody)" stroke="#b94f34" stroke-width="10"/>
    <path d="M-83 28 Q-112 110 -72 240 Q0 270 72 240 Q112 110 83 28 Q0 -3 -83 28Z" fill="url(#cream)" stroke="#e6bd91" stroke-width="6"/>
    <!-- arms, rotating independently -->
    <g transform="translate(-128 28) rotate(${leftArm})"><path d="M0 0 Q-48 30 -75 105" fill="none" stroke="#ed914e" stroke-width="48" stroke-linecap="round"/><circle cx="-79" cy="117" r="27" fill="#fff0d2" stroke="#c96a3d" stroke-width="7"/><path d="M-91 117 Q-79 105 -67 117" fill="none" stroke="#d58b68" stroke-width="4"/></g>
    <g transform="translate(128 28) rotate(${rightArm})"><path d="M0 0 Q48 30 75 105" fill="none" stroke="#ed914e" stroke-width="48" stroke-linecap="round"/><circle cx="79" cy="117" r="27" fill="#fff0d2" stroke="#c96a3d" stroke-width="7"/><path d="M67 117 Q79 105 91 117" fill="none" stroke="#d58b68" stroke-width="4"/></g>
    <!-- large fox head and ears -->
    <path d="M-112 -150 L-155 -300 Q-158 -330 -128 -315 L-25 -250 Q0 -260 25 -250 L128 -315 Q158 -330 155 -300 L112 -150 Q90 -55 0 -48 Q-90 -55 -112 -150Z" fill="#f18b4b" stroke="#b94f34" stroke-width="10"/>
    <path d="M-128 -300 L-82 -244 L-110 -183Z M128 -300 L82 -244 L110 -183Z" fill="#f7b0a0" stroke="#d76e62" stroke-width="5"/>
    <path d="M-104 -158 Q-78 -238 0 -230 Q78 -238 104 -158 Q92 -68 0 -58 Q-92 -68 -104 -158Z" fill="#fff0d2" stroke="#e6bd91" stroke-width="6"/>
    <ellipse cx="-43" cy="-160" rx="22" ry="${eyeH}" fill="#fff"/><ellipse cx="43" cy="-160" rx="22" ry="${eyeH}" fill="#fff"/>
    <ellipse cx="-40" cy="-158" rx="10" ry="${Math.max(2, eyeH*.72)}" fill="#3b2c2b"/><ellipse cx="46" cy="-158" rx="10" ry="${Math.max(2, eyeH*.72)}" fill="#3b2c2b"/>
    <path d="M-66 -197 Q-43 -212 -22 -198 M22 -198 Q43 -212 66 -197" fill="none" stroke="#9a4d39" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="0" cy="-108" rx="15" ry="11" fill="#49333a"/>
    <path d="M0 -98 Q-3 -82 -18 -80 M0 -98 Q3 -82 18 -80" fill="none" stroke="#9b6654" stroke-width="5" stroke-linecap="round"/>
    <g transform="translate(0 -73) translate(0 0) rotate(0)"><g>${mouth}</g></g>
    <circle cx="-82" cy="-110" r="17" fill="#f4a0a0" opacity=".7"/><circle cx="82" cy="-110" r="17" fill="#f4a0a0" opacity=".7"/>
    <!-- scarf -->
    <path d="M-90 -45 Q0 -12 90 -45 L77 5 Q0 34 -77 5Z" fill="#5bb8ad" stroke="#328a84" stroke-width="7"/>
    <path d="M52 -5 Q112 28 90 102 L54 83 L65 15Z" fill="#43a69e" stroke="#328a84" stroke-width="6"/>
  </g>
  <!-- foreground flowers sway with wind -->
  <g filter="url(#paperShadow)">
    <g transform="translate(410 925) rotate(${flowerTilt})"><path d="M0 0 Q-4 45 0 85" stroke="#347f50" stroke-width="8" fill="none"/><circle cx="0" cy="-8" r="15" fill="#f8c85f"/><g fill="#f58eaa"><ellipse cx="0" cy="-34" rx="12" ry="21"/><ellipse cx="0" cy="18" rx="12" ry="21"/><ellipse cx="-26" cy="-8" rx="21" ry="12"/><ellipse cx="26" cy="-8" rx="21" ry="12"/></g></g>
    <g transform="translate(1450 950) rotate(${-flowerTilt})"><path d="M0 0 Q4 45 0 85" stroke="#347f50" stroke-width="8" fill="none"/><circle cx="0" cy="-8" r="15" fill="#f8c85f"/><g fill="#f3a2c0"><ellipse cx="0" cy="-34" rx="12" ry="21"/><ellipse cx="0" cy="18" rx="12" ry="21"/><ellipse cx="-26" cy="-8" rx="21" ry="12"/><ellipse cx="26" cy="-8" rx="21" ry="12"/></g></g>
    <g transform="translate(1240 980) scale(.72)"><path d="M0 0 Q0 40 0 70" stroke="#347f50" stroke-width="9"/><circle cy="-10" r="14" fill="#ffe08a"/><g fill="#a68bd4"><ellipse cy="-35" rx="12" ry="20"/><ellipse cy="15" rx="12" ry="20"/><ellipse cx="-25" cy="-10" rx="20" ry="12"/><ellipse cx="25" cy="-10" rx="20" ry="12"/></g></g>
  </g>
  <g font-family="Noto Sans, sans-serif" text-anchor="middle" font-weight="800">
    <text x="960" y="92" font-size="46" fill="#fffaf0" stroke="#4d8b88" stroke-width="3" paint-order="stroke">${xml(title)}</text>
  </g>
  </svg>`;
}

export function buildStoryPaperCutFrames({ durationSeconds, width = 1920, height = 1080, action = "idle", expression = "happy", title, characterName } = {}) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) {
    throw new Error("Story Paper Cut scene duration must be greater than 0 and no more than 30 seconds.");
  }
  // 24fps gives continuous limb, tail, cloud, butterfly, blink and breathing motion.
  return Array.from({ length: Math.ceil(durationSeconds * 24) }, (_, i) =>
    renderStoryPaperCutFrame({ width, height, timeSeconds: i / 24, action, expression, title, characterName })
  );
}

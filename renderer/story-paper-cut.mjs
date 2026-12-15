function xml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" })[c]);
}
const actions = new Set(["idle","wave","talk","walk","jump"]);
const expressions = new Set(["happy","surprised","thinking","sad","angry"]);
export function renderStoryPaperCutFrame({width=1920,height=1080,timeSeconds=0,action="idle",expression="happy",title="A little story",characterName="Story Hero"}={}) {
  if (!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<180||width>3840||height>2160) throw new Error("Story Paper Cut frame dimensions are invalid.");
  if (!Number.isFinite(timeSeconds)||timeSeconds<0||timeSeconds>3600) throw new Error("Story Paper Cut time is invalid.");
  action=actions.has(action)?action:"idle"; expression=expressions.has(expression)?expression:"happy";
  const p=timeSeconds*Math.PI*2;
  const bob=action==="jump"?-Math.abs(Math.sin(p*1.5))*90:action==="walk"?-Math.abs(Math.sin(p*2))*22:Math.sin(p)*6;
  const la=action==="wave"?-55+Math.sin(p*2.2)*30:action==="talk"?-22+Math.sin(p*4)*12:action==="walk"?Math.sin(p*2)*28:-8;
  const ra=action==="walk"?-Math.sin(p*2)*28:action==="jump"?-65:20;
  const l=action==="walk"?Math.sin(p*2)*25:action==="jump"?-22:0, r=action==="walk"?-Math.sin(p*2)*25:action==="jump"?22:0;
  const blink=Math.pow(Math.max(0,Math.sin(p*.55)),26), eye=Math.max(2,29*(1-blink*.95));
  const mouth=action==="talk"?`<ellipse cx="0" cy="0" rx="17" ry="${4+Math.abs(Math.sin(p*4))*16}" fill="#7b2634"/>`:expression==="surprised"?'<ellipse cx="0" cy="0" rx="13" ry="19" fill="#7b2634"/>':expression==="sad"?'<path d="M-20 8 Q0 -8 20 8" fill="none" stroke="#7b2634" stroke-width="8"/>':'<path d="M-23 -2 Q0 30 23 -2 Q0 10 -23 -2" fill="#a92c42" stroke="#7b2634" stroke-width="4"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1920 1080" role="img" aria-label="Paper Cut character ${xml(characterName)}">
  <defs><filter id="shadow" x="-35%" y="-35%" width="170%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="8"/><feOffset dx="7" dy="12"/><feComponentTransfer><feFuncA type="linear" slope=".3"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#83d4ef"/><stop offset="1" stop-color="#d5f2e8"/></linearGradient><linearGradient id="shirt" x2="0" y2="1"><stop stop-color="#f78c55"/><stop offset="1" stop-color="#d94d42"/></linearGradient></defs>
  <rect width="1920" height="1080" fill="url(#sky)"/><circle cx="1515" cy="205" r="112" fill="#ffe9a4"/><path d="M0 730 Q260 620 520 730 T1040 730 T1560 700 T1920 710 V1080 H0Z" fill="#9bd28b"/><path d="M0 880 Q420 790 840 885 T1680 860 T1920 880 V1080 H0Z" fill="#67ad70"/>
  <g fill="#fff9e9" opacity=".9"><ellipse cx="340" cy="230" rx="92" ry="27"/><ellipse cx="390" cy="208" rx="55" ry="35"/><ellipse cx="445" cy="232" rx="74" ry="25"/></g>
  <g filter="url(#shadow)" transform="translate(960 ${590+bob})">
  <ellipse cx="0" cy="360" rx="225" ry="34" fill="#315b50" opacity=".25"/>
  <g transform="translate(-90 250) rotate(${l})"><path d="M-34 -10 Q-58 72 -52 145 L-2 145 Q10 65 18 -10Z" fill="#e8a66e" stroke="#b97a53" stroke-width="7"/><path d="M-48 130 Q-78 160 -112 164 Q-135 169 -132 146 L-83 116Z" fill="#7a5142"/></g>
  <g transform="translate(90 250) rotate(${r})"><path d="M-18 -10 Q8 72 16 145 L66 145 Q68 65 42 -10Z" fill="#e8a66e" stroke="#b97a53" stroke-width="7"/><path d="M24 130 Q54 160 88 164 Q111 169 108 146 L59 116Z" fill="#7a5142"/></g>
  <path d="M-145 -5 Q-175 100 -130 245 Q0 285 130 245 Q175 100 145 -5Z" fill="url(#shirt)" stroke="#a94339" stroke-width="9"/><path d="M-105 20 L0 75 L105 20 L75 245 L-75 245Z" fill="#ffbd69" stroke="#c98242" stroke-width="6"/><circle cx="0" cy="160" r="24" fill="#ffe08a" stroke="#c28a3e" stroke-width="7"/>
  <g transform="translate(-132 28) rotate(${la})"><path d="M0 0 Q-65 25 -82 104" stroke="#e8a66e" stroke-width="48" fill="none" stroke-linecap="round"/><circle cx="-82" cy="119" r="25" fill="#f0bd8a" stroke="#b97a53" stroke-width="7"/></g>
  <g transform="translate(132 28) rotate(${ra})"><path d="M0 0 Q65 25 82 104" stroke="#e8a66e" stroke-width="48" fill="none" stroke-linecap="round"/><circle cx="82" cy="119" r="25" fill="#f0bd8a" stroke="#b97a53" stroke-width="7"/></g>
  <path d="M-120 -112 Q-155 -235 -70 -286 Q0 -325 70 -286 Q155 -235 120 -112 Q85 -12 0 0 Q-85 -12 -120 -112Z" fill="#f0bd8a" stroke="#b97a53" stroke-width="9"/><path d="M-112 -220 Q-90 -320 0 -300 Q90 -320 112 -220 Q65 -245 0 -232 Q-65 -245 -112 -220Z" fill="#573a32" stroke="#382923" stroke-width="8"/>
  <ellipse cx="-45" cy="-120" rx="23" ry="${eye}" fill="#fffaf0"/><ellipse cx="45" cy="-120" rx="23" ry="${eye}" fill="#fffaf0"/><ellipse cx="-45" cy="-118" rx="11" ry="${Math.max(1,eye*.65)}" fill="#30231f"/><ellipse cx="45" cy="-118" rx="11" ry="${Math.max(1,eye*.65)}" fill="#30231f"/><path d="M-67 -165 Q-45 -180 -24 -165 M24 -165 Q45 -180 67 -165" stroke="#573a32" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M0 -86 L-10 -58 Q0 -48 10 -58Z" fill="#d99872"/><g transform="translate(0 -26)">${mouth}</g>
  </g><text x="960" y="92" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="42" font-weight="700" fill="#fff8e8">${xml(title)}</text></svg>`;
}
export function buildStoryPaperCutFrames({durationSeconds,width=1920,height=1080,action="idle",expression="happy",title,characterName}={}) {
  if (!Number.isFinite(durationSeconds)||durationSeconds<=0||durationSeconds>30) throw new Error("Story Paper Cut scene duration must be greater than 0 and no more than 30 seconds.");
  return Array.from({length:Math.ceil(durationSeconds*24)},(_,i)=>renderStoryPaperCutFrame({width,height,timeSeconds:i/24,action,expression,title,characterName}));
}

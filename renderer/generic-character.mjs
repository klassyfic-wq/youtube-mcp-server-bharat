import { renderCharacterFrame as renderVectorCharacterFrame, validateCharacterSpec as validateVectorCharacterSpec } from "./character-engine.mjs";
const ACTIONS = new Set(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]);
const EXPRESSIONS = new Set(["happy","sad","surprised","angry","thinking","neutral"]);
const clamp = (n,a,b) => Math.min(b,Math.max(a,n));
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const hash = s => { let h=2166136261; for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);} return h>>>0; };
const validColor = (v,f) => typeof v==="string" && /^#[0-9a-f]{6}$/i.test(v) ? v : f;
function stageViewBox(width,height){const aspect=width/height;const viewWidth=1080*aspect;return {x:(1920-viewWidth)/2,y:0,width:viewWidth,height:1080};}
export function validateCharacterSpec(input) {
  if(!input || typeof input!=="object" || Array.isArray(input)) throw new TypeError("Character specification must be an object.");
  const name=typeof input.name==="string"?input.name.trim():"";
  if(!name || name.length>80) throw new Error("Character name must contain 1 to 80 characters.");
  const p=input.palette||{}, a=input.appearance||{}, r=input.proportions||{};
  const vectorParts=input.parts===undefined?undefined:validateVectorCharacterSpec({name,parts:input.parts}).parts;
  const archetype=["human","animal","robot","fantasy"].includes(input.archetype)?input.archetype:"human";
  return {schemaVersion:1,id:typeof input.id==="string" && /^[a-z0-9_-]{1,64}$/i.test(input.id)?input.id:"character-"+hash(name).toString(16),name,archetype,
    palette:{body:validColor(p.body,"#d9a06c"),hair:validColor(p.hair,"#342b2a"),clothing:validColor(p.clothing,"#4e79a7"),accent:validColor(p.accent,"#f0c45b"),outline:validColor(p.outline,"#382d2a"),background:validColor(p.background,"#8fc9e8")},
    appearance:{headShape:["round","oval","square"].includes(a.headShape)?a.headShape:"round",hairStyle:["short","long","spiky","none"].includes(a.hairStyle)?a.hairStyle:"short",hasTail:a.hasTail===true||archetype==="animal",hasEars:a.hasEars!==false,accessory:typeof a.accessory==="string"?a.accessory.slice(0,40):"",eyeColor:validColor(a.eyeColor,"#292525"),bodyShape:["slim","average","round"].includes(a.bodyShape)?a.bodyShape:"average",distinctiveMark:typeof a.distinctiveMark==="string"?a.distinctiveMark.slice(0,80):"",clothingPattern:["plain","stripes","dots"].includes(a.clothingPattern)?a.clothingPattern:"plain"},
    proportions:{headScale:clamp(Number.isFinite(r.headScale)?r.headScale:1,.65,1.5),limbScale:clamp(Number.isFinite(r.limbScale)?r.limbScale:1,.65,1.4)},
    ...(vectorParts?{parts:vectorParts}:{}),source:{kind:["text","reference_image","research","mixed"].includes(input.source?.kind)?input.source.kind:"text",referenceId:typeof input.source?.referenceId==="string"?input.source.referenceId.slice(0,100):undefined,notes:typeof input.source?.notes==="string"?input.source.notes.slice(0,1000):undefined}};
}
/** Provider-free starter; a research/vision/LLM planner can produce the same versioned schema. */
export function createCharacterSpecFromDescription(description, options={}) {
  if(typeof description!=="string" || description.trim().length<2 || description.length>2000) throw new Error("Character description must contain 2 to 2000 characters.");
  const text=description.trim(), low=text.toLowerCase(), seed=hash(text);
  const archetype=/\b(robot|android|droid|machine)\b/.test(low)?"robot":/\b(dragon|fairy|wizard|monster|alien|mythic|fantasy)\b/.test(low)?"fantasy":/\b(fox|dog|cat|rabbit|lion|tiger|bird|elephant|monkey|bear|horse)\b/.test(low)?"animal":"human";
  const colors=["#e6a06b","#c77b55","#8b6fbd","#5c9db7","#d49b35","#6eaa79","#d8798c"], clothes=["#d85b48","#3d6fa5","#4f936c","#8058a5","#d49b35","#34465f"];
  return validateCharacterSpec({name:options.name||text.split(/[,.!?\n]/)[0].slice(0,80)||"New Character",archetype,style:options.style||"2D illustrated",
    palette:{body:colors[seed%colors.length],hair:["#2c2530","#513b2d","#a45c2c","#d9b35e"][seed%4],clothing:clothes[(seed>>>4)%clothes.length],accent:colors[(seed>>>8)%colors.length]},
    appearance:{headShape:archetype==="robot"?"square":"round",hairStyle:/long hair|braid|ponytail/.test(low)?"long":/spiky/.test(low)?"spiky":/bald|robot/.test(low)?"none":"short",hasTail:archetype==="animal"||/\btail\b/.test(low),hasEars:archetype!=="robot",accessory:/glasses/.test(low)?"glasses":/crown/.test(low)?"crown":""},
    source:{kind:"text",notes:text}});
}
function pose(action,t) {
 const p=t*Math.PI*2, gait=Math.sin(p*2), dance=Math.sin(p*2), jump=Math.max(0,Math.sin(p*1.5));
 const anticipation=action==="jump"&&Math.sin(p*1.5)<0.12?0.9:1;
 const bob=action==="jump"?-jump*85*anticipation:(action==="walk"?-Math.abs(gait)*14:action==="run"?-Math.abs(gait)*24:action==="dance"?Math.sin(p)*14:Math.sin(p)*3);
 const torsoTilt=action==="run"?7:action==="walk"?3:action==="jump"?Math.sin(p*1.5)*-5:action==="dance"?Math.sin(p)*8:0;
 const squash=action==="jump"?(jump>.92?.88:jump>.35?1.12:1):action==="run"?1.02:1;
 return {
  bob,torsoTilt,squash,
  la:action==="wave"?-78+Math.sin(p*2)*30:action==="talk"?-18+Math.sin(p*4)*12:action==="point"?-68:(action==="walk"||action==="run")?gait*(action==="run"?38:28):action==="dance"?dance*58:-8,
  ra:(action==="walk"||action==="run")?-gait*(action==="run"?38:28):action==="jump"?-72:action==="dance"?-dance*58:18,
  ll:(action==="walk"||action==="run")?-gait*(action==="run"?38:28):action==="jump"?-24:0,
  rl:(action==="walk"||action==="run")?gait*(action==="run"?38:28):action==="jump"?24:0,
  tail:Math.sin(p*1.2)*22,blink:Math.pow(Math.max(0,Math.sin(p*.5)),22),
  mouth:action==="talk"?8+Math.abs(Math.sin(p*4))*16:6
 };
}
function backgroundMarkup(input, fallbackSky) {
  const spec = input && typeof input === "object" ? input : {};
  const environment = ["meadow", "forest", "city", "space", "beach", "room", "mountain"].includes(spec.environment) ? spec.environment : "meadow";
  const sky = validColor(spec.skyColor, fallbackSky);
  const ground = validColor(spec.groundColor, "#78b96c");
  const accent = validColor(spec.accentColor, "#fff1b4");
  if (environment === "forest") return '<rect width="1920" height="1080" fill="' + sky + '"/><circle cx="1510" cy="190" r="95" fill="' + accent + '"/><path d="M0 700 Q500 600 950 720 T1920 690 V1080 H0Z" fill="' + ground + '"/><g fill="#356c4d"><path d="M150 760 L260 300 L370 760Z M420 760 L540 220 L660 760Z M1320 760 L1440 260 L1560 760Z M1580 760 L1700 330 L1820 760Z"/></g>';
  if (environment === "city") return '<rect width="1920" height="1080" fill="' + sky + '"/><circle cx="1540" cy="180" r="90" fill="' + accent + '"/><rect y="790" width="1920" height="290" fill="#515a68"/><g fill="' + ground + '"><rect x="80" y="430" width="240" height="360"/><rect x="360" y="300" width="280" height="490"/><rect x="690" y="480" width="230" height="310"/><rect x="1200" y="350" width="250" height="440"/><rect x="1490" y="250" width="300" height="540"/></g><g fill="#ffe6a1"><path d="M130 490h45v55h-45z M230 490h45v55h-45z M410 360h50v60h-50z M520 360h50v60h-50z M1260 410h45v55h-45z M1360 410h45v55h-45z M1560 320h55v60h-55z M1670 320h55v60h-55z"/></g>';
  if (environment === "space") return '<rect width="1920" height="1080" fill="#111a42"/><circle cx="1450" cy="280" r="175" fill="' + accent + '"/><path d="M0 900 Q500 770 1000 900 T1920 850 V1080 H0Z" fill="' + ground + '"/><g fill="#fff"><circle cx="180" cy="150" r="7"/><circle cx="420" cy="300" r="5"/><circle cx="760" cy="120" r="8"/><circle cx="1080" cy="240" r="5"/><circle cx="1740" cy="500" r="7"/><circle cx="1620" cy="90" r="4"/></g>';
  if (environment === "beach") return '<rect width="1920" height="1080" fill="' + sky + '"/><circle cx="1500" cy="190" r="115" fill="' + accent + '"/><path d="M0 610 Q400 560 800 630 T1600 600 T1920 620 V860 H0Z" fill="#3e9fc1"/><path d="M0 820 Q400 760 900 830 T1920 800 V1080 H0Z" fill="' + ground + '"/><path d="M0 850 Q450 790 900 860 T1920 830" fill="none" stroke="#e8f5f5" stroke-width="20"/>';
  if (environment === "room") return '<rect width="1920" height="1080" fill="' + sky + '"/><rect y="780" width="1920" height="300" fill="' + ground + '"/><rect x="1250" y="170" width="390" height="420" rx="12" fill="#d8f0f8" stroke="' + accent + '" stroke-width="24"/><path d="M1445 170V590 M1250 380H1640" stroke="' + accent + '" stroke-width="18"/><rect x="250" y="620" width="500" height="160" rx="22" fill="#a36d4f"/>';
  if (environment === "mountain") return '<rect width="1920" height="1080" fill="' + sky + '"/><circle cx="1510" cy="190" r="100" fill="' + accent + '"/><path d="M0 830 L390 350 L720 830 L1080 280 L1510 840 L1770 440 L1920 650 V1080 H0Z" fill="' + ground + '"/><path d="M290 470L390 350L490 470L430 445L390 405L350 445Z M950 440L1080 280L1210 440L1130 405L1080 345L1030 405Z" fill="#f3f5f7"/>';
  return '<rect width="1920" height="1080" fill="' + sky + '"/><circle cx="1530" cy="205" r="110" fill="' + accent + '"/><path d="M0 760 Q350 630 690 760 T1380 750 T1920 735 V1080 H0Z" fill="' + ground + '"/>';
}

export function renderGenericCharacterFrame(o={}) {
 const s=validateCharacterSpec(o.character), w=Number.isFinite(o.width)?o.width:1920,h=Number.isFinite(o.height)?o.height:1080;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<320||h<180||w>3840||h>2160) throw new Error("Character frame dimensions must be integers within 320x180 and 3840x2160.");
 const action=ACTIONS.has(o.action)?o.action:"idle", expression=EXPRESSIONS.has(o.expression)?o.expression:"happy";
 const q=pose(action,clamp(Number.isFinite(o.timeSeconds)?o.timeSeconds:0,0,3600)),c=s.palette,a=s.appearance,r=s.proportions;
 const background = o.includeBackground === false ? "" : backgroundMarkup(o.backgroundSpec, c.background);
 const torsoWidth = a.bodyShape === "round" ? 145 : a.bodyShape === "slim" ? 95 : 120;
 const micro = Math.sin((Number.isFinite(o.timeSeconds)?o.timeSeconds:0)*2.7);
 const eyeDrift = Math.sin((Number.isFinite(o.timeSeconds)?o.timeSeconds:0)*0.83)*1.8;
 const browLift = expression==="surprised" ? -5 : expression==="sad" ? 4 : micro*2.2;
 const hand = (x,y,phase) => {
   const curl = Math.sin((Number.isFinite(o.timeSeconds)?o.timeSeconds:0)*5+phase)*3;
   return '<g transform="translate('+x+' '+y+') rotate('+curl+')"><ellipse cx="0" cy="0" rx="27" ry="23" fill="url(#skinGradient)" stroke="'+c.outline+'" stroke-width="5"/><path d="M-17 -10 Q-27 -35 -20 -48 Q-12 -55 -8 -43 L-5 -20 M-5 -16 Q-12 -48 -3 -55 Q7 -59 9 -43 L10 -17 M10 -13 Q8 -43 18 -45 Q29 -43 25 -25 L21 -4 M-20 4 Q-42 -12 -48 0 Q-49 11 -31 20" fill="none" stroke="'+c.outline+'" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>';
 };
 const brows = expression === "angry"
  ? '<path d="M-75 '+(-145+browLift)+' L-18 '+(-125+browLift)+' M18 '+(-125+browLift)+' L75 '+(-145+browLift)+'" stroke="'+c.outline+'" stroke-width="12" stroke-linecap="round"/>'
  : expression === "sad"
  ? '<path d="M-75 '+(-132+browLift)+' Q-45 '+(-155+browLift)+' -18 '+(-132+browLift)+' M18 '+(-132+browLift)+' Q45 '+(-155+browLift)+' 75 '+(-132+browLift)+'" stroke="'+c.outline+'" stroke-width="10" fill="none" stroke-linecap="round"/>'
  : expression === "surprised"
  ? '<path d="M-72 '+(-165+browLift)+' Q-45 '+(-190+browLift)+' -18 '+(-165+browLift)+' M18 '+(-165+browLift)+' Q45 '+(-190+browLift)+' 72 '+(-165+browLift)+'" stroke="'+c.outline+'" stroke-width="10" fill="none" stroke-linecap="round"/>'
  : expression === "thinking"
  ? '<path d="M-75 '+(-145+browLift)+' Q-45 '+(-165+browLift)+' -18 '+(-145+browLift)+' M18 '+(-128+browLift)+' L75 '+(-145+browLift)+'" stroke="'+c.outline+'" stroke-width="10" fill="none" stroke-linecap="round"/>'
  : '<path d="M-70 '+(-145+browLift)+' Q-45 '+(-158+browLift)+' -18 '+(-145+browLift)+' M18 '+(-145+browLift)+' Q45 '+(-158+browLift)+' 70 '+(-145+browLift)+'" stroke="'+c.outline+'" stroke-width="9" fill="none" stroke-linecap="round"/>';
 const eyeHeight = (expression === "happy" ? 18 : expression === "surprised" ? 34 : 28) * (1-q.blink*.95);
 const eyeY = -105 + micro*0.7;
 const cheekPulse = expression==="happy" ? 0.42 + Math.max(0,micro)*0.12 : expression==="sad" ? 0.18 : 0.08;
 const eyeWidth = expression === "surprised" ? 25 : 22;
 const cheeks = '<ellipse cx="-75" cy="-55" rx="20" ry="10" fill="#e88982" opacity="'+cheekPulse+'"/><ellipse cx="75" cy="-55" rx="20" ry="10" fill="#e88982" opacity="'+cheekPulse+'"/>';
 const viewBox=stageViewBox(w,h);
 const positionX = Number.isFinite(o.positionX) ? clamp(o.positionX, 160, 1760) : 960;
 const gazeX = Number.isFinite(o.gazeX) ? clamp(o.gazeX,-10,10) : 0;
 const gazeY = Number.isFinite(o.gazeY) ? clamp(o.gazeY,-10,10) : 0;
 const positionY = Number.isFinite(o.positionY) ? clamp(o.positionY, 420, 760) : 570;
 const actorScale = Number.isFinite(o.actorScale) ? clamp(o.actorScale, 0.35, 1.25) : 1;
 if(s.parts){
  const vector=renderVectorCharacterFrame({spec:{name:s.name,parts:s.parts},width:w,height:h,timeSeconds:clamp(Number.isFinite(o.timeSeconds)?o.timeSeconds:0,0,3600),action,expression,background:null,includeBackground:false,positionX,positionY:positionY+q.bob,scale:actorScale*q.squash,mouthShape:o.mouthShape,gazeX,gazeY});
  const inner=vector.replace(/^<svg[^>]*>/,"").replace(/<\/svg>\s*$/,"");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+viewBox.x+' '+viewBox.y+' '+viewBox.width+' '+viewBox.height+'">'+background+'<g>'+inner+'</g><text x="960" y="90" text-anchor="middle" font-family="sans-serif" font-size="38" font-weight="700" fill="#fff">'+esc(o.title||s.name)+'</text></svg>';
 }
 const hair=a.hairStyle==="none"?"":a.hairStyle==="long"?'<path d="M-100 -165 Q-145 -80 -125 95 L-75 120 L-78 -65 M100 -165 Q145 -80 125 95 L75 120 L78 -65"/>':a.hairStyle==="spiky"?'<path d="M-105 -120 L-125 -205 L-58 -165 L-22 -225 L12 -165 L80 -208 L72 -135 Q0 -180 -105 -120Z"/>':'<path d="M-105 -125 Q-110 -215 0 -215 Q110 -215 105 -125 Q45 -175 0 -165 Q-50 -175 -105 -125Z"/>';
 const ears=a.hasEars?'<path d="M-82 -155 Q-145 -245 -158 -150 Q-150 -95 -90 -95Z M82 -155 Q145 -245 158 -150 Q150 -95 90 -95Z" fill="'+c.body+'" stroke="'+c.outline+'" stroke-width="9"/>':"";
 const tail=a.hasTail?'<path d="M130 125 Q245 65 205 -15 Q180 -55 155 -10 Q190 35 125 65" transform="rotate('+q.tail+' 140 70)" fill="none" stroke="'+c.body+'" stroke-width="38" stroke-linecap="round"/>':"";
 const mouthShape = typeof o.mouthShape === "string" ? o.mouthShape : "";
 const visemeSize = ({A:[13,8],B:[18,4],C:[22,10],D:[20,18],E:[25,12],F:[17,7],G:[24,16],H:[12,6],X:[18,3]})[mouthShape] || null;
 const mouth=visemeSize ? '<ellipse cx="0" cy="0" rx="'+visemeSize[0]+'" ry="'+visemeSize[1]+'" fill="#5b2424"/>' : expression==="surprised"?'<ellipse cx="0" cy="0" rx="15" ry="22" fill="#5b2424"/>':expression==="sad"?'<path d="M-24 10 Q0 -12 24 10" fill="none" stroke="#5b2424" stroke-width="8"/>':expression==="thinking"?'<path d="M-18 4 Q0 -5 18 4" fill="none" stroke="#5b2424" stroke-width="7" stroke-linecap="round"/>':'<ellipse cx="0" cy="0" rx="20" ry="'+(action==="talk"?q.mouth:expression==="happy"?12:5)+'" fill="#5b2424"/>';
 const accessory=a.accessory==="glasses"?'<g fill="none" stroke="#292d35" stroke-width="8"><circle cx="-48" cy="-115" r="35"/><circle cx="48" cy="-115" r="35"/><path d="M-13 -115 H13"/></g>':a.accessory==="crown"?'<path d="M-70 -195 L-55 -245 L-15 -210 L0 -255 L20 -210 L58 -245 L70 -195Z" fill="#f5c84d" stroke="#8b6225" stroke-width="8"/>':"";
 const robot=s.archetype==="robot"?'<rect x="-58" y="-35" width="116" height="55" rx="12" fill="#6e8797"/><circle cx="-25" cy="-8" r="8" fill="#8cf0ff"/><circle cx="25" cy="-8" r="8" fill="#8cf0ff"/>':"";
 const leg=(x,rot,dir)=>'<g transform="translate('+x+' 285) rotate('+rot+')"><path d="M0 0 L'+(12*dir)+' 140 L'+(55*dir)+' 155" stroke="'+c.body+'" stroke-width="'+(44*r.limbScale)+'" fill="none" stroke-linecap="round"/><ellipse cx="'+(60*dir)+'" cy="158" rx="42" ry="20" fill="'+c.clothing+'"/></g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+viewBox.x+' '+viewBox.y+' '+viewBox.width+' '+viewBox.height+'" role="img" aria-label="Animated character '+esc(s.name)+'"><defs><linearGradient id="skinGradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".42" stop-color=\"'+c.body+'\"/><stop offset="1" stop-color="#39251f" stop-opacity=".22"/></linearGradient><linearGradient id="clothGradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset=".55" stop-color=\"'+c.clothing+'\"/><stop offset="1" stop-color="#172033" stop-opacity=".28"/></linearGradient><filter id="shadow"><feGaussianBlur in="SourceAlpha" stdDeviation="8"/><feOffset dx="5" dy="10"/><feComponentTransfer><feFuncA type="linear" slope=".25"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'+background+'<g transform="translate('+positionX+' '+(positionY+q.bob)+') scale('+actorScale+' '+(actorScale*q.squash)+') rotate('+q.torsoTilt+' 0 150)" filter="url(#shadow)">'+tail+leg(-54,q.ll,-1)+leg(54,q.rl,1)+'<path d="M-'+torsoWidth+' 10 Q-'+(torsoWidth+35)+' 110 -'+(torsoWidth-10)+' 290 Q0 340 '+(torsoWidth-10)+' 290 Q'+(torsoWidth+35)+' 110 '+torsoWidth+' 10Z" fill="url(#clothGradient)" stroke="'+c.outline+'" stroke-width="10"/><g transform="translate(-115 55) rotate('+q.la+')"><path d="M0 0 Q-55 45 -75 130" stroke="url(#skinGradient)" stroke-width="42" stroke-linecap="round" fill="none"/>'+hand(-75,135,0)+'</g><g transform="translate(115 55) rotate('+q.ra+')"><path d="M0 0 Q55 45 75 130" stroke="url(#skinGradient)" stroke-width="42" stroke-linecap="round" fill="none"/>'+hand(75,135,1.7)+'</g><ellipse cx="0" cy="-100" rx="'+(108*r.headScale)+'" ry="'+(a.headShape==="oval"?135:a.headShape==="square"?105:116)*r.headScale+'" fill="url(#skinGradient)" stroke="'+c.outline+'" stroke-width="10"/>'+ears+(hair?hair.replace("<path","<path fill=\""+c.hair+"\" stroke=\""+c.outline+"\" stroke-width=\"9\"") :"")+brows+'<ellipse cx="-43" cy="'+eyeY+'" rx="'+eyeWidth+'" ry="'+eyeHeight+'" fill="#fff"/><ellipse cx="43" cy="'+eyeY+'" rx="'+eyeWidth+'" ry="'+eyeHeight+'" fill="#fff"/><circle cx="'+(-43+gazeX+eyeDrift)+'" cy="'+(-103+gazeY)+'" r="'+(expression==="surprised"?13:11)+'" fill="'+a.eyeColor+'"/><circle cx="'+(43+gazeX+eyeDrift)+'" cy="'+(-103+gazeY)+'" r="'+(expression==="surprised"?13:11)+'" fill="'+a.eyeColor+'"/><circle cx="'+(-46+gazeX+eyeDrift)+'" cy="-108" r="4" fill="#fff"/><circle cx="'+(40+gazeX+eyeDrift)+'" cy="-108" r="4" fill="#fff"/>'+cheeks+robot+'<g transform="translate(0 -35)">'+mouth+'</g>'+accessory+'<path d="M-35 -5 Q0 15 35 -5" fill="none" stroke="'+c.accent+'" stroke-width="8"/></g><text x="960" y="90" text-anchor="middle" font-family="sans-serif" font-size="38" font-weight="700" fill="#fff">'+esc(o.title||s.name)+'</text></svg>';
}
export function buildGenericCharacterFrames({character,durationSeconds,fps=24,width=1920,height=1080,action="idle",expression="happy",title,backgroundSpec}={}) {
 if(!Number.isFinite(durationSeconds)||durationSeconds<=0||durationSeconds>30) throw new Error("Generic character scene duration must be greater than 0 and no more than 30 seconds.");
 if(!Number.isInteger(fps)||fps<1||fps>30) throw new Error("Generic character frame rate must be between 1 and 30 fps.");
 const spec=validateCharacterSpec(character);
 return Array.from({length:Math.ceil(durationSeconds*fps)},(_,i)=>renderGenericCharacterFrame({character:spec,width,height,timeSeconds:i/fps,action,expression,title,backgroundSpec}));
}
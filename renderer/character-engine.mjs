const ACTIONS = new Set(["idle","wave","talk","walk","run","jump","point","dance","turn","sit"]);
const EXPRESSIONS = new Set(["neutral","happy","surprised","thinking","sad","angry"]);
const SHAPES = new Set(["ellipse","circle","rect","path"]);
const MOTIONS = new Set(["bob","sway","wave","walk","blink","talk","tail","jump","dance","turn","point","sit"]);
const COLOR = /^#[0-9a-f]{6}$/i;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/;

function finite(v, fallback=0) { return Number.isFinite(v) ? v : fallback; }
function escapeXml(v) { return String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c])); }
function number(v) { return Number(finite(v)).toFixed(3); }

export function validateCharacterSpec(spec) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error("CharacterSpec must be an object.");
  if (typeof spec.name !== "string" || !spec.name.trim() || spec.name.length > 100) throw new Error("CharacterSpec.name is required (max 100 characters).");
  if (!Array.isArray(spec.parts) || spec.parts.length < 1 || spec.parts.length > 100) throw new Error("CharacterSpec.parts must contain 1 to 100 vector parts.");
  const ids = new Set();
  for (const part of spec.parts) {
    if (!part || typeof part !== "object" || typeof part.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(part.id) || ids.has(part.id)) throw new Error("Each character part needs a unique safe id.");
    ids.add(part.id);
    if (!SHAPES.has(part.shape)) throw new Error(`Unsupported vector shape for part ${part.id}.`);
    const required=part.shape==="ellipse"?["cx","cy","rx","ry"]:part.shape==="circle"?["cx","cy","r"]:part.shape==="rect"?["x","y","width","height"]:["d"];
    for(const key of required)if(part[key]===undefined)throw new Error(`Missing ${key} for character part ${part.id}.`);
    for(const key of required.filter(key=>key!=="d"))if(!Number.isFinite(part[key]))throw new Error(`Invalid ${key} for character part ${part.id}.`);
    const positive=part.shape==="ellipse"?["rx","ry"]:part.shape==="circle"?["r"]:part.shape==="rect"?["width","height"]:[];
    for(const key of positive)if(part[key]<=0)throw new Error(`Character part ${part.id} requires positive ${key}.`);
    if(part.shape==="rect"&&part.rx!==undefined&&(!Number.isFinite(part.rx)||part.rx<0))throw new Error(`Invalid corner radius for part ${part.id}.`);
    if(part.strokeWidth!==undefined&&(!Number.isFinite(part.strokeWidth)||part.strokeWidth<0||part.strokeWidth>100))throw new Error(`Invalid stroke width for part ${part.id}.`);
    if (part.fill !== undefined && !COLOR.test(part.fill)) throw new Error(`Invalid fill color for part ${part.id}.`);
    if (part.stroke !== undefined && !COLOR.test(part.stroke)) throw new Error(`Invalid stroke color for part ${part.id}.`);
    if (part.shape === "path" && (typeof part.d !== "string" || part.d.length > 12000 || !PATH.test(part.d))) throw new Error(`Invalid SVG path for part ${part.id}.`);
    for (const key of ["x","y","cx","cy","rx","ry","r","width","height","rotation","pivotX","pivotY","strokeWidth","z"]) {
      if (part[key] !== undefined && (!Number.isFinite(part[key]) || Math.abs(part[key]) > 10000)) throw new Error(`Invalid ${key} for part ${part.id}.`);
    }
    if (part.parent !== undefined && typeof part.parent !== "string") throw new Error(`Invalid parent for part ${part.id}.`);\n    if (part.gaze !== undefined && typeof part.gaze !== "boolean") throw new Error(`Invalid gaze flag for part ${part.id}.`);
    if (part.z !== undefined && (!Number.isFinite(part.z)||Math.abs(part.z)>1000)) throw new Error(`Invalid z-order for part ${part.id}.`);
    if (part.expressions !== undefined && (!Array.isArray(part.expressions)||part.expressions.some(value=>!EXPRESSIONS.has(value)))) throw new Error(`Invalid expression visibility for part ${part.id}.`);
    if (part.viseme !== undefined && !["A","B","C","D","E","F","G","H","X"].includes(part.viseme)) throw new Error(`Invalid viseme for part ${part.id}.`);
    if (part.motion !== undefined && !MOTIONS.has(part.motion)) throw new Error(`Unsupported motion channel for part ${part.id}.`);
    if (part.motions !== undefined && (!Array.isArray(part.motions)||part.motions.length>6||new Set(part.motions).size!==part.motions.length||part.motions.some(channel=>!MOTIONS.has(channel)))) throw new Error(`Invalid motion channels for part ${part.id}.`);
  }
  const byId=new Map(spec.parts.map(part=>[part.id,part]));
  for (const part of spec.parts) {
    if (part.parent && !ids.has(part.parent)) throw new Error(`Unknown parent part ${part.parent}.`);
    const seen=new Set([part.id]);let parent=part.parent;
    while(parent){if(seen.has(parent))throw new Error("Character part parent hierarchy contains a cycle.");seen.add(parent);parent=byId.get(parent)?.parent;}
  }
  return spec;
}

function motionFor(channel, t, action) {
  const phase = t * Math.PI * 2;
  if (channel === "bob") return Math.sin(phase * 1.1) * 3;
  if (channel === "sway") return Math.sin(phase * 0.8) * 7;
  if (channel === "wave") return action === "wave" ? Math.sin(phase * 2.2) * 28 : 0;
  if (channel === "walk") return action === "walk" || action === "run" ? Math.sin(phase * (action === "run" ? 3.2 : 1.8)) * 24 : 0;
  if (channel === "blink") return Math.pow(Math.max(0, Math.sin(phase * 0.37)), 24);
  if (channel === "talk") return action === "talk" ? Math.abs(Math.sin(phase * 3.6)) * 12 : 0;
  if (channel === "tail") return Math.sin(phase * 1.3) * 18;
  if (channel === "jump") return action === "jump" ? -Math.pow(Math.max(0,Math.sin(phase*1.5)),2)*70 : 0;
  if (channel === "dance") return action === "dance" ? Math.sin(phase*2)*32 : 0;
  if (channel === "turn") return action === "turn" ? Math.sin(phase)*24 : 0;
  if (channel === "point") return action === "point" ? -45 : 0;
  if (channel === "sit") return action === "sit" ? 20 : 0;
  return 0;
}

function motionOffset(channel,t,action) {
  if(channel==="walk")return [motionFor("walk",t,action),0];
  if(channel==="bob")return [0,motionFor("bob",t,action)];
  if(channel==="jump")return [0,motionFor("jump",t,action)];
  return [0,0];
}

function renderPart(part, t, action, expression, mouthShape, gazeX=0, gazeY=0) {
  const x = finite(part.x, finite(part.cx));
  const y = finite(part.y, finite(part.cy));
  const channels=Array.isArray(part.motions)?part.motions:part.motion?[part.motion]:[];
  const [motionX,motionY]=channels.reduce((total,channel)=>{const offset=motionOffset(channel,t,action);return [total[0]+offset[0],total[1]+offset[1]];},[0,0]);
  const dx=motionX+(part.gaze===true?Math.max(-12,Math.min(12,finite(gazeX))):0),dy=motionY+(part.gaze===true?Math.max(-10,Math.min(10,finite(gazeY))):0);
  const rotation=finite(part.rotation)+channels.reduce((total,channel)=>total+(channel==="jump"?0:motionFor(channel,t,action)),0);
  const px = finite(part.pivotX,x), py = finite(part.pivotY,y);
  const transform = `translate(${number(dx)} ${number(dy)}) rotate(${number(rotation)} ${number(px)} ${number(py)})`;
  const fill = part.fill || "none", stroke = part.stroke || "none", sw = number(finite(part.strokeWidth,0));
  let shape = "";
  if (part.shape === "ellipse") shape = `<ellipse cx="${number(x)}" cy="${number(y)}" rx="${number(part.rx)}" ry="${number(part.ry)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  if (part.shape === "circle") shape = `<circle cx="${number(x)}" cy="${number(y)}" r="${number(part.r)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  if (part.shape === "rect") shape = `<rect x="${number(x)}" y="${number(y)}" width="${number(part.width)}" height="${number(part.height)}" rx="${number(finite(part.rx,0))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  if (part.shape === "path") shape = `<path d="${escapeXml(part.d)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const visible = (!Array.isArray(part.expressions) || part.expressions.includes(expression)) && (!part.viseme || part.viseme===mouthShape);
  const opacity = visible ? (channels.includes("blink") ? Math.max(0.05,1-motionFor("blink",t,action)) : 1) : 0;
  return `<g id="part-${part.id}" transform="${transform}" opacity="${number(opacity)}">${shape}</g>`;
}

export function renderCharacterFrame({spec,width=1920,height=1080,timeSeconds=0,action="idle",expression="neutral",background="#dcecf5",includeBackground=true,positionX=960,positionY=570,scale=1,mouthShape,gazeX=0,gazeY=0}={}) {
  validateCharacterSpec(spec);
  if (!Number.isInteger(width)||!Number.isInteger(height)||width<320||height<180||width>3840||height>2160) throw new Error("Character frame dimensions are invalid.");
  if (!Number.isFinite(timeSeconds)||timeSeconds<0||timeSeconds>3600) throw new Error("Character frame time is invalid.");
  if (!ACTIONS.has(action)) action="idle";
  if (!EXPRESSIONS.has(expression)) expression="neutral";
  if (includeBackground && background !== null && !COLOR.test(background)) throw new Error("Character frame background must be a hex color.");
  if (!Number.isFinite(positionX)||!Number.isFinite(positionY)||!Number.isFinite(scale)||scale<0.25||scale>2) throw new Error("Character stage transform is invalid.");
  const byId=new Map(spec.parts.map(part=>[part.id,part]));
  const parts=[...spec.parts].sort((a,b)=>finite(a.z,0)-finite(b.z,0)).map(part=>{
    let rendered=renderPart(part,timeSeconds,action,expression,mouthShape,gazeX,gazeY),parent=part.parent,depth=0;
    while(parent&&depth++<100){
      const ancestor=byId.get(parent);if(!ancestor)break;
      const ax=finite(ancestor.x,finite(ancestor.cx)),ay=finite(ancestor.y,finite(ancestor.cy));
      const channels=Array.isArray(ancestor.motions)?ancestor.motions:ancestor.motion?[ancestor.motion]:[];
      const [dx,dy]=channels.reduce((total,channel)=>{const offset=motionOffset(channel,timeSeconds,action);return [total[0]+offset[0],total[1]+offset[1]];},[0,0]);
      const rotation=finite(ancestor.rotation)+channels.reduce((total,channel)=>total+(channel==="jump"?0:motionFor(channel,timeSeconds,action)),0);
      const px=finite(ancestor.pivotX,ax),py=finite(ancestor.pivotY,ay);
      rendered='<g transform="translate('+number(dx)+' '+number(dy)+') rotate('+number(rotation)+' '+number(px)+' '+number(py)+')">'+rendered+'</g>';
      parent=ancestor.parent;
    }
    return rendered;
  }).join("");
  const bg=includeBackground&&background?`<rect width="1920" height="1080" fill="${background}"/>`:"";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1920 1080" role="img" aria-label="${escapeXml(spec.name)} character animation">${bg}<g transform="translate(${number(positionX)} ${number(positionY)}) scale(${number(scale)}) translate(-960 -570)"><g id="character" data-expression="${expression}">${parts}</g></g></svg>`;
}

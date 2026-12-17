import { renderGenericCharacterFrame, validateCharacterSpec } from "./generic-character.mjs";

const ACTIONS = new Set(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]);
const EXPRESSIONS = new Set(["happy","sad","surprised","angry","thinking","neutral"]);
const clamp = (n,a,b)=>Math.min(b,Math.max(a,n));

export function validateMultiCharacterScene(input) {
  if (!input || typeof input !== "object" || !Array.isArray(input.characters) || input.characters.length < 1 || input.characters.length > 4) {
    throw new Error("Character scenes require between 1 and 4 characters.");
  }
  const ids = new Set();
  const characters = input.characters.map((actor,index)=>{
    if (!actor || typeof actor !== "object") throw new Error("Every cast member must be an object.");
    const character = validateCharacterSpec(actor.character);
    const id = typeof actor.id === "string" && /^[a-z0-9_-]{1,64}$/i.test(actor.id) ? actor.id : character.id;
    if (ids.has(id)) throw new Error("Character IDs must be unique within a scene.");
    ids.add(id);
    const x = Number.isFinite(actor.positionX) ? clamp(actor.positionX,180,1740) : input.characters.length === 1 ? 960 : [610,1310,850,1070][index];
    const y = Number.isFinite(actor.positionY) ? clamp(actor.positionY,430,760) : 570;
    const scale = Number.isFinite(actor.scale) ? clamp(actor.scale,.35,.9) : input.characters.length > 2 ? .62 : .82;
    const action = ACTIONS.has(actor.action) ? actor.action : "idle";
    const expression = EXPRESSIONS.has(actor.expression) ? actor.expression : "happy";
    return {id,character,positionX:x,positionY:y,scale,action,expression,dialogue:typeof actor.dialogue==="string"?actor.dialogue.slice(0,1000):"",gazeTarget:typeof actor.gazeTarget==="string"?actor.gazeTarget.slice(0,64):undefined,mouthCues:Array.isArray(actor.mouthCues)?actor.mouthCues.filter(c=>c&&Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.end>c.start&&/^[A-HX]$/.test(c.shape)).slice(0,5000):[]};
  });
  const interactions=Array.isArray(input.interactions)?input.interactions.slice(0,12).map(item=>({actorId:String(item.actorId||""),targetId:String(item.targetId||""),type:["approach","wave_to","point_to","react_to","handoff"].includes(item.type)?item.type:"react_to",startSeconds:Number.isFinite(item.startSeconds)?clamp(item.startSeconds,0,30):0,endSeconds:Number.isFinite(item.endSeconds)?clamp(item.endSeconds,0,30):30})):[];
  for(const interaction of interactions){if(!ids.has(interaction.actorId)||!ids.has(interaction.targetId)||interaction.actorId===interaction.targetId||interaction.endSeconds<=interaction.startSeconds)throw new Error("Character interaction references must identify two different cast members and a valid time range.");}
  const camera=input.cameraSpec&&typeof input.cameraSpec==="object"?{zoom:clamp(Number.isFinite(input.cameraSpec.zoom)?input.cameraSpec.zoom:1,1,1.5),offsetX:clamp(Number.isFinite(input.cameraSpec.offsetX)?input.cameraSpec.offsetX:0,-300,300),offsetY:clamp(Number.isFinite(input.cameraSpec.offsetY)?input.cameraSpec.offsetY:0,-150,150)}:{zoom:1,offsetX:0,offsetY:0};
  return {characters,interactions,camera,backgroundSpec:input.backgroundSpec||{},title:typeof input.title==="string"?input.title.slice(0,160):""};
}

export function buildMultiCharacterFrames({scene,durationSeconds,fps=24,width=1920,height=1080}={}) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) throw new Error("Multi-character scene duration must be greater than 0 and no more than 30 seconds.");
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw new Error("Multi-character frame rate must be between 1 and 30 fps.");
  const spec=validateMultiCharacterScene(scene);
  return Array.from({length:Math.ceil(durationSeconds*fps)},(_,frameIndex)=>{
    const timeSeconds=frameIndex/fps;
    const layers=spec.characters.map((actor,index)=>{
      const cue=actor.mouthCues.find(c=>timeSeconds>=c.start&&timeSeconds<c.end);
      let positionX=actor.positionX, action=(cue||actor.dialogue)? "talk":actor.action, expression=actor.expression, gazeX=0;
      const target=spec.characters.find(item=>item.id===actor.gazeTarget);
      if(target)gazeX=target.positionX<actor.positionX?-7:7;
      for(const interaction of spec.interactions){
        if(interaction.actorId!==actor.id||timeSeconds<interaction.startSeconds||timeSeconds>interaction.endSeconds)continue;
        const other=spec.characters.find(item=>item.id===interaction.targetId);if(!other)continue;
        const progress=clamp((timeSeconds-interaction.startSeconds)/(interaction.endSeconds-interaction.startSeconds),0,1);
        if(interaction.type==="approach")positionX=actor.positionX+(other.positionX-actor.positionX)*progress*.45;
        if(interaction.type==="wave_to")action="wave";
        if(interaction.type==="point_to"||interaction.type==="handoff")action="point";
        if(interaction.type==="react_to")expression="surprised";
        gazeX=other.positionX<actor.positionX?-7:7;
      }
      const svg=renderGenericCharacterFrame({
        character:actor.character,width,height,timeSeconds,action,expression,
        backgroundSpec:spec.backgroundSpec,includeBackground:index===0,positionX,positionY:actor.positionY,
        actorScale:actor.scale,mouthShape:cue?.shape,gazeX,showTitle:false
      });
      const inner=svg.replace(/^<svg[^>]*>/,"").replace(/<\/svg>\s*$/,"").replace(/<text x="960" y="90"[\s\S]*?<\/text>/g,"");
      return inner;
    });
    const heading=spec.title?'<text x="960" y="78" text-anchor="middle" font-family="sans-serif" font-size="36" font-weight="700" fill="#fff">'+spec.title.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]))+'</text>':"";
    const viewWidth=1920/spec.camera.zoom,viewHeight=1080/spec.camera.zoom,viewX=(1920-viewWidth)/2+spec.camera.offsetX,viewY=(1080-viewHeight)/2+spec.camera.offsetY;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+viewX+' '+viewY+' '+viewWidth+' '+viewHeight+'">'+layers.join("")+heading+'</svg>';
  });
}

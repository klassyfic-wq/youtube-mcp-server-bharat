import { renderGenericCharacterFrame, validateCharacterSpec } from "./generic-character.mjs";

const ACTIONS = new Set(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]);
const EXPRESSIONS = new Set(["happy","sad","surprised","angry","thinking","neutral"]);
const clamp = (n,a,b)=>Math.min(b,Math.max(a,n));
const escapeXml = value => String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/'/g,"&apos;");

export function validateMultiCharacterScene(input) {
  if (!input || typeof input !== "object" || !Array.isArray(input.characters) || input.characters.length < 1 || input.characters.length > 4) {
    throw new Error("Character scenes require between 1 and 4 characters.");
  }
  const ids = new Set();
  const characters = input.characters.map((actor,index)=>{
    if (!actor || typeof actor !== "object") throw new Error("Every cast member must be an object.");
    // Accept the canonical {character:{...}} form plus common MCP aliases.
    // This prevents harmless wrapper naming differences from invalidating an otherwise valid cast.
    const rawCharacter = actor.character ?? actor.characterSpec ?? actor.spec ?? (typeof actor.name === "string" ? actor : undefined);
    const character = validateCharacterSpec(rawCharacter);
    const requestedId = actor.id ?? actor.characterId;
    const id = typeof requestedId === "string" && /^[a-z0-9_-]{1,64}$/i.test(requestedId) ? requestedId : character.id;
    if (ids.has(id)) throw new Error("Character IDs must be unique within a scene.");
    ids.add(id);
    const x = Number.isFinite(actor.positionX) ? clamp(actor.positionX,180,1740) : input.characters.length === 1 ? 960 : [610,1310,850,1070][index];
    const y = Number.isFinite(actor.positionY) ? clamp(actor.positionY,430,760) : 570;
    const scale = Number.isFinite(actor.scale) ? clamp(actor.scale,.35,.9) : input.characters.length > 2 ? .62 : .82;
    const action = ACTIONS.has(actor.action) ? actor.action : "idle";
    const expression = EXPRESSIONS.has(actor.expression) ? actor.expression : "happy";
    const timedCues = (items, key, allowed) => Array.isArray(items) ? items.filter(c => c && Number.isFinite(c.startSeconds) && Number.isFinite(c.endSeconds) && c.startSeconds >= 0 && c.endSeconds > c.startSeconds && allowed.has(c[key])).slice(0,100) : [];
    const actionCues = timedCues(actor.actionCues, "action", ACTIONS);
    const expressionCues = timedCues(actor.expressionCues, "expression", EXPRESSIONS);
    const dialogueStartSeconds = Number.isFinite(actor.dialogueStartSeconds) ? clamp(actor.dialogueStartSeconds,0,30) : 0;
    const dialogueDurationSeconds = Number.isFinite(actor.dialogueDurationSeconds) ? clamp(actor.dialogueDurationSeconds,0,30) : undefined;
    return {id,character,positionX:x,positionY:y,scale,action,expression,dialogue:typeof actor.dialogue==="string"?actor.dialogue.slice(0,1000):"",dialogueStartSeconds,dialogueDurationSeconds,gazeTarget:typeof actor.gazeTarget==="string"?actor.gazeTarget.slice(0,64):undefined,actionCues,expressionCues,mouthCues:Array.isArray(actor.mouthCues)?actor.mouthCues.filter(c=>c&&Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&/^[A-HX]$/.test(c.shape)).slice(0,5000):[]};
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
  const compactStage=width/height<1.2;
  const viewWidth=1080*width/height,viewHeight=1080;
  const stagePositions=spec.characters.map((actor,index)=>compactStage
    ? {x:960,y:1080*(index+1)/(spec.characters.length+1),scale:Math.min(actor.scale,.82/Math.sqrt(spec.characters.length))}
    : {x:actor.positionX,y:actor.positionY,scale:actor.scale});
  return Array.from({length:Math.ceil(durationSeconds*fps)},(_,frameIndex)=>{
    const timeSeconds=frameIndex/fps;
    const layers=spec.characters.map((actor,index)=>{
      const cue=actor.mouthCues.find(c=>timeSeconds>=c.start&&timeSeconds<c.end);
      const actionCue=actor.actionCues.find(c=>timeSeconds>=c.startSeconds&&timeSeconds<c.endSeconds);
      const expressionCue=actor.expressionCues.find(c=>timeSeconds>=c.startSeconds&&timeSeconds<c.endSeconds);
      const estimatedDialogueDuration=actor.dialogueDurationSeconds ?? Math.min(30,Math.max(1,actor.dialogue.length/12));
      const dialogueActive=actor.dialogue.length>0&&timeSeconds>=actor.dialogueStartSeconds&&timeSeconds<actor.dialogueStartSeconds+estimatedDialogueDuration;
      let positionX=stagePositions[index].x,positionY=stagePositions[index].y, action=cue||dialogueActive?"talk":actionCue?.action??actor.action, expression=expressionCue?.expression??actor.expression, gazeX=0,gazeY=0;
      const targetIndex=spec.characters.findIndex(item=>item.id===actor.gazeTarget);
      const target=targetIndex>=0?stagePositions[targetIndex]:null;
      if(target&&!compactStage)gazeX=target.x<positionX?-7:7;
      for(const interaction of spec.interactions){
        if(timeSeconds<interaction.startSeconds||timeSeconds>interaction.endSeconds)continue;
        const isActor=interaction.actorId===actor.id,isTarget=interaction.targetId===actor.id;
        if(!isActor&&!isTarget)continue;
        const otherId=isActor?interaction.targetId:interaction.actorId;
        const otherIndex=spec.characters.findIndex(item=>item.id===otherId);if(otherIndex<0)continue;
        const other=stagePositions[otherIndex];
        const progress=clamp((timeSeconds-interaction.startSeconds)/(interaction.endSeconds-interaction.startSeconds),0,1);
        if(isActor&&interaction.type==="approach"){
          if(compactStage)positionY=stagePositions[index].y+(other.y-stagePositions[index].y)*progress*.3;
          else positionX=stagePositions[index].x+(other.x-stagePositions[index].x)*progress*.45;
        }
        if(isActor&&interaction.type==="wave_to")action="wave";
        if(isActor&&(interaction.type==="point_to"||interaction.type==="handoff"))action="point";
        if(isActor&&interaction.type==="react_to")expression="surprised";
        if(isTarget){
          if(interaction.type==="wave_to"||interaction.type==="handoff")expression="happy";
          else if(interaction.type==="point_to"||interaction.type==="react_to")expression="surprised";
        }
        if(compactStage)gazeY=other.y<stagePositions[index].y?-6:6;
        else gazeX=other.x<stagePositions[index].x?-7:7;
      }
      const svg=renderGenericCharacterFrame({
        character:actor.character,width,height,timeSeconds,action,expression,
        backgroundSpec:spec.backgroundSpec,includeBackground:index===0,positionX,positionY,
        actorScale:stagePositions[index].scale,mouthShape:cue?.shape,gazeX,gazeY,showTitle:false
      });
      const inner=svg.replace(/^<svg[^>]*>/,"").replace(/<\/svg>\s*$/,"").replace(/<text x="960" y="90"[\s\S]*?<\/text>/g,"");
      return '<g aria-label="'+escapeXml(actor.character.name)+'" data-character-id="'+actor.id+'">'+inner+'</g>';
    });
    const heading=spec.title?'<text x="960" y="78" text-anchor="middle" font-family="sans-serif" font-size="36" font-weight="700" fill="#fff">'+spec.title.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]))+'</text>':"";
    const cameraWidth=viewWidth/spec.camera.zoom,cameraHeight=viewHeight/spec.camera.zoom,cameraX=(1920-cameraWidth)/2+spec.camera.offsetX,cameraY=(1080-cameraHeight)/2+spec.camera.offsetY;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+cameraX+' '+cameraY+' '+cameraWidth+' '+cameraHeight+'">'+layers.join("")+heading+'</svg>';
  });
}

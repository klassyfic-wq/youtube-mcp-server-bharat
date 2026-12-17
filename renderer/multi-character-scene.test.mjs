import test from "node:test";
import assert from "node:assert/strict";
import { buildMultiCharacterFrames, validateMultiCharacterScene } from "./multi-character-scene.mjs";

const character=(id,name)=>({id,name,archetype:"human",palette:{body:"#d9a06c",clothing:"#4e79a7"},appearance:{headShape:"round"}});
const scene={title:"Friends meet",characters:[
 {id:"main",character:character("main","Mira"),positionX:620,action:"wave",expression:"happy",gazeTarget:"friend"},
 {id:"friend",character:character("friend","Ari"),positionX:1320,action:"point",expression:"surprised",gazeTarget:"main"}
],interactions:[{actorId:"main",targetId:"friend",type:"approach",startSeconds:0,endSeconds:2},{actorId:"friend",targetId:"main",type:"wave_to",startSeconds:1,endSeconds:3}],cameraSpec:{zoom:1.1}};

test("validates multi-character casts and interaction references",()=>{
 assert.equal(validateMultiCharacterScene(scene).characters.length,2);
 assert.throws(()=>validateMultiCharacterScene({...scene,interactions:[{actorId:"missing",targetId:"friend",type:"wave_to"}]}),/references/);
});
test("renders multiple animated character layers and a shot-level camera viewBox",()=>{
 const frames=buildMultiCharacterFrames({scene,durationSeconds:2,fps:2});
 assert.equal(frames.length,4);
 assert.match(frames[0],/Mira/);
 assert.match(frames[0],/Ari/);
 assert.match(frames[0],/viewBox=/);
 assert.match(frames[0],/Friends meet/);
});

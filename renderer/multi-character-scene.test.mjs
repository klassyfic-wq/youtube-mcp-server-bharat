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

test("renders a single-character scene centered on stage for narration lip-sync",()=>{
 const single={title:"Solo hero",characters:[{id:"solo",character:character("solo","Mira"),action:"talk",expression:"happy",mouthCues:[{start:0,end:0.5,shape:"A"}]}]};
 assert.equal(validateMultiCharacterScene(single).characters.length,1);
 const frames=buildMultiCharacterFrames({scene:single,durationSeconds:1,fps:2});
 assert.equal(frames.length,2);
 assert.match(frames[0],/Mira/);
 assert.match(frames[0],/viewBox=/);
});

test("uses provisional talking animation from timed dialogue while lip-sync cues are pending",()=>{
 const base={id:"solo",character:character("solo","Mira"),action:"idle",expression:"happy"};
 const withDialogue={title:"Solo",characters:[{...base,dialogue:"Hello there.",dialogueStartSeconds:0}]};
 const withoutDialogue={title:"Solo",characters:[base]};
 const a=buildMultiCharacterFrames({scene:withDialogue,durationSeconds:1,fps:1});
 const b=buildMultiCharacterFrames({scene:withoutDialogue,durationSeconds:1,fps:1});
 assert.notEqual(a[0],b[0]);
 assert.match(a[0],/Mira/);
});
test("composes portrait scenes with a portrait viewport and vertically staged cast",()=>{
 const frames=buildMultiCharacterFrames({scene,durationSeconds:1,fps:1,width:1080,height:1920});
 const viewBox=frames[0].match(/viewBox="([^"]+)"/)?.[1].split(" ").map(Number);
 assert.ok(viewBox && Math.abs(viewBox[2]/viewBox[3] - 1080/1920) < 1e-6);
 assert.match(frames[0],/width="1080" height="1920"/);
});

test("accepts MCP characterSpec/characterId aliases and timed action/expression cues",()=>{
 const aliasScene={characters:[{characterId:"mira",characterSpec:character("mira","Mira"),dialogue:"Hello",dialogueStartSeconds:1,actionCues:[{startSeconds:2,endSeconds:3,action:"wave"}],expressionCues:[{startSeconds:1,endSeconds:2,expression:"surprised"}]}]};
 const normalized=validateMultiCharacterScene(aliasScene);
 assert.equal(normalized.characters[0].id,"mira");
 assert.equal(normalized.characters[0].dialogueStartSeconds,1);
 assert.equal(normalized.characters[0].actionCues[0].action,"wave");
 assert.equal(normalized.characters[0].expressionCues[0].expression,"surprised");
 const frames=buildMultiCharacterFrames({scene:aliasScene,durationSeconds:3,fps:2});
 assert.match(frames[2],/Mira/);
});
test("rejects invalid timed animation cues without rejecting the full cast",()=>{
 const normalized=validateMultiCharacterScene({characters:[{id:"mira",character:character("mira","Mira"),actionCues:[{startSeconds:2,endSeconds:1,action:"wave"},{startSeconds:0,endSeconds:1,action:"explode"}]}]});
 assert.equal(normalized.characters[0].actionCues.length,0);
});

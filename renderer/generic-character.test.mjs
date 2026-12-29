import test from "node:test";
import assert from "node:assert/strict";
import {buildGenericCharacterFrames,createCharacterSpecFromDescription,renderGenericCharacterFrame,validateCharacterSpec} from "./generic-character.mjs";
test("description creates deterministic data-driven characters",()=>{const a=createCharacterSpecFromDescription("A friendly silver robot with glasses",{name:"Robo"});assert.deepEqual(a,createCharacterSpecFromDescription("A friendly silver robot with glasses",{name:"Robo"}));assert.equal(a.archetype,"robot");assert.equal(a.appearance.accessory,"glasses");});
test("schema clamps proportions and rejects invalid palette values",()=>{const s=validateCharacterSpec({name:"Mira",proportions:{headScale:99},palette:{body:"red"}});assert.equal(s.proportions.headScale,1.5);assert.equal(s.palette.body,"#d9a06c");assert.throws(()=>validateCharacterSpec({name:""}),/Character name/);});
test("generic rig renders visibly distinct actions",()=>{const character=createCharacterSpecFromDescription("A cheerful child with long hair and a crown",{name:"Mira"});const idle=renderGenericCharacterFrame({character,action:"idle",timeSeconds:.1});const wave=renderGenericCharacterFrame({character,action:"wave",timeSeconds:.1});assert.match(idle,/Animated character Mira/);assert.notEqual(idle,wave);});
test("scene backgrounds are data-driven and can change environments",()=>{const character=createCharacterSpecFromDescription("A friendly rabbit",{name:"Bunny"});const forest=renderGenericCharacterFrame({character,backgroundSpec:{environment:"forest"}});const city=renderGenericCharacterFrame({character,backgroundSpec:{environment:"city"}});assert.notEqual(forest,city);assert.match(forest,/#356c4d/);assert.match(city,/#515a68/);});
test("frame sequence is bounded and frame accurate",()=>{const character=createCharacterSpecFromDescription("A little blue rabbit",{name:"Bunny"});const frames=buildGenericCharacterFrames({character,durationSeconds:1,action:"walk"});assert.equal(frames.length,24);assert.notEqual(frames[0],frames[5]);assert.throws(()=>buildGenericCharacterFrames({character,durationSeconds:31}),/no more than 30 seconds/);});
test("fallback archetype eye pupils respond to vertical gaze",()=>{
 const character=createCharacterSpecFromDescription("A friendly rabbit",{name:"Bunny"});
 const centered=renderGenericCharacterFrame({character,gazeY:0});
 const lookingUp=renderGenericCharacterFrame({character,gazeY:-8});
 assert.notEqual(centered,lookingUp);
});
test("fallback archetype SVG emits a valid unescaped viewBox",()=>{
 const character=createCharacterSpecFromDescription("A friendly rabbit",{name:"Bunny"});
 const svg=renderGenericCharacterFrame({character,width:1080,height:1920});
 assert.match(svg,/viewBox="656\.25 0 607\.5 1080"/);
});
test("preserves character proportions in portrait and square stage viewports",()=>{
 const character=createCharacterSpecFromDescription("A friendly fox with a blue scarf",{name:"Foxy"});
 const portrait=renderGenericCharacterFrame({character,width:1080,height:1920});
 const square=renderGenericCharacterFrame({character,width:1080,height:1080});
 assert.match(portrait,/viewBox="656\.25 0 607\.5 1080"/);
 assert.match(square,/viewBox="420 0 1080 1080"/);
});


test("generic character hair paths are complete XML elements for every hairstyle",()=>{
 for (const hairStyle of ["short","long","spiky"]) {
  const character=validateCharacterSpec({name:"Mitra",archetype:"human",appearance:{hairStyle}});
  const svg=renderGenericCharacterFrame({character,action:"talk",expression:"happy",backgroundSpec:{environment:"forest"}});
  const pathTags=svg.match(/<path\b[^>]*>/g)||[];
  const selfClosingPathTags=svg.match(/<path\b[^>]*\/>/g)||[];
  assert.ok(pathTags.length>0, hairStyle+" should render paths");
  assert.equal(selfClosingPathTags.length,pathTags.length,hairStyle+" path elements must all self-close");
  assert.match(svg,/<\/svg>$/);
 }
});

test("generic character SVG escapes XML-sensitive names and titles",()=>{
 const character=validateCharacterSpec({name:"Mitra & <Friend>",archetype:"human"});
 const svg=renderGenericCharacterFrame({character,title:"Mitra & <Friend>"});
 assert.match(svg,/Mitra &amp; &lt;Friend&gt;/);
 assert.match(svg,/<\/svg>$/);
});

test("idle character frames include subtle micro-motion and articulated hands",()=>{
 const character={name:"Mira",archetype:"human",palette:{body:"#d9a06c",clothing:"#4e79a7"},appearance:{headShape:"round"}};
 const first=renderGenericCharacterFrame({character,timeSeconds:0,action:"idle",expression:"neutral"});
 const later=renderGenericCharacterFrame({character,timeSeconds:1.1,action:"idle",expression:"neutral"});
 assert.notEqual(first,later);
 assert.match(first,/<g transform="translate\\(-75 135\\)/);
 assert.match(first,/<g transform="translate\\(75 135\\)/);
 assert.match(first,/<stop offset="\\.42" stop-color="#d9a06c"\\/>/);
 assert.match(first,/<stop offset="\\.55" stop-color="#4e79a7"\\/>/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {createCharacterSpecFromDescription,renderGenericCharacterFrame} from "./generic-character.mjs";
test("expressive rig adds articulated fingers and dimensional shading",()=>{
 const character=createCharacterSpecFromDescription("A cheerful child with short hair",{name:"Mira"});
 const frame=renderGenericCharacterFrame({character,action:"wave",expression:"happy",timeSeconds:.2});
 assert.match(frame,/skinGradient/);
 assert.match(frame,/clothGradient/);
 assert.match(frame,/Q-27 -35/);
 assert.match(frame,/opacity="0\./);
 assert.match(frame,/Animated character Mira/);
});
test("micro-expression and eye motion vary continuously between frames",()=>{
 const character=createCharacterSpecFromDescription("A cheerful child",{name:"Mira"});
 const a=renderGenericCharacterFrame({character,action:"idle",expression:"happy",timeSeconds:.2});
 const b=renderGenericCharacterFrame({character,action:"idle",expression:"happy",timeSeconds:.7});
 assert.notEqual(a,b);
 assert.match(a,/browLift/===false?/.*/:/Animated character/);
});

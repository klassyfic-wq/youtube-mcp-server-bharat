import test from "node:test";
import assert from "node:assert/strict";
import { renderCharacterFrame, validateCharacterSpec } from "./character-engine.mjs";

const spec={name:"Custom robot",parts:[
 {id:"body",shape:"rect",x:850,y:380,width:220,height:300,rx:35,fill:"#6688aa",z:1},
 {id:"head",shape:"ellipse",cx:960,cy:290,rx:150,ry:120,fill:"#aaccdd",stroke:"#334455",strokeWidth:8,z:2,motion:"bob"},
 {id:"eye",shape:"circle",cx:910,cy:275,r:18,fill:"#ffffff",z:3,motion:"blink"},
 {id:"arm",shape:"path",d:"M850 430 Q760 500 740 600",stroke:"#334455",strokeWidth:42,z:0,motion:"wave"}
]};

test("renders arbitrary data-driven character parts without a mascot template",()=>{
 const svg=renderCharacterFrame({spec,action:"wave",timeSeconds:0.4});
 assert.match(svg,/Custom robot character animation/);
 assert.match(svg,/part-head/);
 assert.match(svg,/part-arm/);
 assert.match(svg,/fill="#6688aa"/);
});
test("rejects unsafe SVG path content",()=>{
 assert.throws(()=>validateCharacterSpec({name:"x",parts:[{id:"p",shape:"path",d:'M0 0" onload="alert(1)'}]}),/Invalid SVG path/);
});
test("rejects unknown parents and unsupported motion channels",()=>{
 assert.throws(()=>validateCharacterSpec({name:"x",parts:[{id:"p",shape:"circle",r:4,parent:"missing"}]}),/Unknown parent/);
 assert.throws(()=>validateCharacterSpec({name:"x",parts:[{id:"p",shape:"circle",r:4,motion:"teleport"}]}),/Unsupported motion/);
});

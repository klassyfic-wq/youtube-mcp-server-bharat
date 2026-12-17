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
 assert.throws(()=>validateCharacterSpec({name:"x",parts:[{id:"p",shape:"circle",cx:0,cy:0,r:4,parent:"missing"}]}),/Unknown parent/);
 assert.throws(()=>validateCharacterSpec({name:"x",parts:[{id:"p",shape:"circle",cx:0,cy:0,r:4,motion:"teleport"}]}),/Unsupported motion/);
});

test("supports stage transforms and viseme-specific mouth layers",()=>{
 const layered={name:"Layered actor",parts:[
  {id:"head",shape:"ellipse",cx:960,cy:470,rx:150,ry:170,fill:"#e2aa77",z:1},
  {id:"mouth-a",shape:"ellipse",cx:960,cy:560,rx:24,ry:16,fill:"#5b2424",z:3,viseme:"A"},
  {id:"mouth-x",shape:"ellipse",cx:960,cy:560,rx:18,ry:3,fill:"#5b2424",z:3,viseme:"X"}
 ]};
 const svg=renderCharacterFrame({spec:layered,positionX:620,positionY:570,scale:.7,mouthShape:"A",includeBackground:false,background:null});
 assert.match(svg,/translate\(620\.000 570\.000\) scale\(0\.700\)/);
 assert.match(svg,/part-mouth-a/);
 assert.match(svg,/part-mouth-x/);
});
test("rejects cyclic parent rigs",()=>{
 assert.throws(()=>validateCharacterSpec({name:"cycle",parts:[
  {id:"a",shape:"circle",cx:0,cy:0,r:5,parent:"b"},
  {id:"b",shape:"circle",cx:0,cy:0,r:5,parent:"a"}
 ]}),/cycle/);
});

test("supports layered motion channels and gaze offsets on editable pupils",()=>{
 const rig={name:"Gaze actor",parts:[
  {id:"head",shape:"ellipse",cx:960,cy:470,rx:150,ry:170,fill:"#e2aa77",z:1,motions:["bob","jump"]},
  {id:"pupil",shape:"circle",cx:960,cy:440,r:12,fill:"#222222",z:2,parent:"head",gaze:true,motions:["blink","sway"]}
 ]};
 const svg=renderCharacterFrame({spec:rig,action:"wave",timeSeconds:.25,gazeX:7,gazeY:-5,includeBackground:false,background:null});
 assert.match(svg,/part-pupil/);
 assert.match(svg,/translate\(7\.000 -5\.000\)/);
 assert.throws(()=>validateCharacterSpec({name:"bad",parts:[{id:"x",shape:"circle",cx:0,cy:0,r:-2}]}),/positive r/);
 assert.throws(()=>validateCharacterSpec({name:"bad",parts:[{id:"x",shape:"circle",cx:0,cy:0,r:2,motions:["wave","wave"]}]}),/Invalid motion channels/);
});

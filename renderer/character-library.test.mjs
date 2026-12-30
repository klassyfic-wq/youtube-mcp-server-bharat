import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { deleteCharacter, getCharacter, getCharacterVersion, listCharacterVersions, listCharacters, saveCharacter } from "./character-library.mjs";

test("serializes concurrent character saves and preserves owner-scoped versions",async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),"klassyfic-character-library-"));
 try{
  const base={id:"mira",name:"Mira",archetype:"human",parts:[{id:"head",shape:"circle",cx:960,cy:400,r:100,fill:"#e2aa77"}]};
  const [first,second]=await Promise.all([
   saveCharacter({dataDir,owner:"owner-a",character:base}),
   saveCharacter({dataDir,owner:"owner-a",character:{...base,name:"Mira revised"}})
  ]);
  assert.deepEqual([first.version,second.version].sort(),[1,2]);
  const stored=await getCharacter({dataDir,owner:"owner-a",id:"mira"});
  assert.equal(stored.version,2);
  assert.equal(stored.metadata.rigProfile.name,"stylized");
  assert.equal((await listCharacterVersions({dataDir,owner:"owner-a",id:"mira"})).length,2);
  assert.equal((await getCharacterVersion({dataDir,owner:"owner-a",id:"mira",version:1})).character.name,"Mira");
  assert.equal((await getCharacterVersion({dataDir,owner:"owner-a",id:"mira",version:2})).character.name,"Mira revised");
  assert.equal(await getCharacterVersion({dataDir,owner:"owner-b",id:"mira",version:1}),null);
  assert.equal((await listCharacters({dataDir,owner:"owner-a"})).length,1);
  assert.equal(await getCharacter({dataDir,owner:"owner-b",id:"mira"}),null);
  await deleteCharacter({dataDir,owner:"owner-a",id:"mira"});
  assert.equal(await getCharacter({dataDir,owner:"owner-a",id:"mira"}),null);
 }finally{await rm(dataDir,{recursive:true,force:true});}
});

test("rejects reference-image bytes that do not match their declared MIME type",async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),"klassyfic-character-image-"));
 try{
  await assert.rejects(()=>saveCharacter({
   dataDir,owner:"owner-a",
   character:{id:"mira",name:"Mira",parts:[{id:"head",shape:"circle",cx:960,cy:400,r:100}]},
   referenceImageDataUrl:"data:image/png;base64,SGVsbG8="
  }),/does not match its declared image type/);
 }finally{await rm(dataDir,{recursive:true,force:true});}
});

test("keeps reference image assets distinct across immutable character versions",async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),"klassyfic-character-image-versions-"));
 try{
  const character={id:"mira",name:"Mira",parts:[{id:"head",shape:"circle",cx:960,cy:400,r:100}]};
  const image="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/FxoAAAAASUVORK5CYII=";
  const first=await saveCharacter({dataDir,owner:"owner-a",character,referenceImageDataUrl:image});
  const second=await saveCharacter({dataDir,owner:"owner-a",character:{...character,name:"Mira revised"},referenceImageDataUrl:image});
  assert.notEqual(first.metadata.referenceImageFile,second.metadata.referenceImageFile);
  assert.equal((await getCharacterVersion({dataDir,owner:"owner-a",id:"mira",version:1})).metadata.referenceImageFile,first.metadata.referenceImageFile);
 }finally{await rm(dataDir,{recursive:true,force:true});}
});

test("recovers the latest saved character version when the GCSFuse current-record pointer is missing",async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),"klassyfic-character-recovery-"));
 try{
  const character={id:"mira",name:"Mira",parts:[{id:"head",shape:"circle",cx:960,cy:400,r:100}]};
  await saveCharacter({dataDir,owner:"owner-a",character});
  await saveCharacter({dataDir,owner:"owner-a",character:{...character,name:"Mira v2"}});
  const ownerDir=path.join(dataDir,"characters",createHash("sha256").update("owner-a").digest("hex"));
  await rm(path.join(ownerDir,"mira.json"));
  assert.equal((await getCharacter({dataDir,owner:"owner-a",id:"mira"})).character.name,"Mira v2");
  assert.equal((await listCharacters({dataDir,owner:"owner-a"}))[0].character.name,"Mira v2");
 }finally{await rm(dataDir,{recursive:true,force:true});}
});

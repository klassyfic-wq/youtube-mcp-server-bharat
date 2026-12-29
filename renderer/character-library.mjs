import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { validateCharacterSpec } from "./generic-character.mjs";
import { normalizeAssetProvenance } from "./asset-provenance.mjs";
import { resolveRigProfile } from "./rig-library.mjs";

const SAFE_ID=/^[a-z0-9_-]{1,64}$/i;
const writeLocks=new Map();
async function withWriteLock(key,operation){
  const previous=writeLocks.get(key)||Promise.resolve();let release;
  const current=new Promise(resolve=>{release=resolve;});writeLocks.set(key,current);await previous;
  try{return await operation();}finally{release();if(writeLocks.get(key)===current)writeLocks.delete(key);}
}
function safeOwner(owner){if(typeof owner!=="string"||!owner.trim()||owner.length>512)throw new Error("Invalid character-library owner.");return owner;}
function safeId(id){if(typeof id!=="string"||!SAFE_ID.test(id))throw new Error("Invalid character ID.");return id;}
function ownerDir(root,owner){const key=createHash("sha256").update(safeOwner(owner)).digest("hex");return path.join(path.resolve(root),"characters",key);}
async function saveCharacterUnlocked({dataDir,owner,character,metadata={},referenceImageDataUrl}){
  const spec=validateCharacterSpec(character), id=safeId(spec.id), dir=ownerDir(dataDir,owner);
  await mkdir(dir,{recursive:true});
  const previous=await getCharacter({dataDir,owner,id});
  const nextVersion=(previous?.version??0)+1;
  let referenceImageFile=previous?.metadata?.referenceImageFile??null;
  if(typeof referenceImageDataUrl==="string"){
    const match=referenceImageDataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if(!match)throw new Error("Reference image must be a PNG, JPEG or WebP data URL.");
    const encoded=match[2];
    if(encoded.length>Math.ceil(5*1024*1024/3)*4||encoded.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))throw new Error("Reference image contains invalid or oversized Base64 data.");
    const bytes=Buffer.from(encoded,"base64");
    if(!bytes.length||bytes.length>5*1024*1024||bytes.toString("base64")!==encoded)throw new Error("Reference image must be no larger than 5 MiB and use canonical Base64.");
    const isPng=bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const isJpeg=bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    const isWebp=bytes.length>=12&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP";
    if((match[1]==="png"&&!isPng)||(match[1]==="jpeg"&&!isJpeg)||(match[1]==="webp"&&!isWebp))throw new Error("Reference image content does not match its declared image type.");
    const extension=match[1]==="jpeg"?"jpg":match[1];referenceImageFile=id+".v"+String(nextVersion).padStart(8,"0")+".reference."+extension;
    const imageTemp=path.join(dir,referenceImageFile+"."+randomUUID()+".tmp");await writeFile(imageTemp,bytes,{mode:0o600});await rename(imageTemp,path.join(dir,referenceImageFile));
  }
  const assetProvenance=normalizeAssetProvenance(metadata.assetProvenance);
  const rigInput=metadata.rigProfile??spec.rigProfile??"stylized";
  const rigProfile=typeof rigInput==="string"?resolveRigProfile(rigInput):resolveRigProfile(rigInput?.name??"stylized",rigInput);
  const record={id,owner,version:nextVersion,character:spec,metadata:{rigProfile,sourceUrls:Array.isArray(metadata.sourceUrls)?metadata.sourceUrls.filter(v=>typeof v==="string").slice(0,30):[],license:typeof metadata.license==="string"?metadata.license.slice(0,300):"unknown",assetProvenance,referenceAssetId:typeof metadata.referenceAssetId==="string"?metadata.referenceAssetId.slice(0,128):null,referenceImageFile},updatedAt:new Date().toISOString()};
  const versionDir=path.join(dir,"versions",id);
  await mkdir(versionDir,{recursive:true});
  const versionTarget=path.join(versionDir,String(record.version).padStart(8,"0")+".json");
  const versionTemp=versionTarget+"."+randomUUID()+".tmp";
  await writeFile(versionTemp,JSON.stringify(record,null,2),{encoding:"utf8",mode:0o600});
  await rename(versionTemp,versionTarget);
  const target=path.join(dir,id+".json"), temp=target+"."+randomUUID()+".tmp";
  await writeFile(temp,JSON.stringify(record,null,2),{encoding:"utf8",mode:0o600});
  await rename(temp,target);
  return record;
}
export async function saveCharacter(args){
  const key=path.join(ownerDir(args.dataDir,args.owner),safeId(validateCharacterSpec(args.character).id));
  return withWriteLock(key,()=>saveCharacterUnlocked(args));
}

export async function getCharacter({dataDir,owner,id}){
  const dir=ownerDir(dataDir,owner),safe=safeId(id),file=path.join(dir,safe+".json");
  try{const record=JSON.parse(await readFile(file,"utf8"));if(record.owner!==owner||record.id!==safe)throw new Error("Character ownership or identity mismatch.");return record;}
  catch(error){
    if(error?.code!=="ENOENT")throw error;
    // GCSFuse rename is not a transactional pointer update. If a process stops
    // after writing the immutable snapshot but before publishing the latest
    // record, recover the character from its newest completed version.
    const versionDir=path.join(dir,"versions",safe);
    let names=[];try{names=await readdir(versionDir);}catch(versionError){if(versionError?.code==="ENOENT")return null;throw versionError;}
    const versions=names.filter(name=>/^\d{8}\.json$/.test(name)).sort().reverse();
    for(const name of versions){const version=Number(name.slice(0,8));const record=await getCharacterVersion({dataDir,owner,id:safe,version});if(record)return record;}
    return null;
  }
}
export async function listCharacters({dataDir,owner}){
  const dir=ownerDir(dataDir,owner);await mkdir(dir,{recursive:true});
  const names=await readdir(dir),ids=new Set();
  for(const name of names){if(name.endsWith(".json")&&SAFE_ID.test(name.slice(0,-5)))ids.add(name.slice(0,-5));}
  const versionRoot=path.join(dir,"versions");
  let versionIds=[];try{versionIds=await readdir(versionRoot);}catch(error){if(error?.code!=="ENOENT")throw error;}
  for(const id of versionIds)if(SAFE_ID.test(id))ids.add(id);
  const records=[];for(const id of ids){const record=await getCharacter({dataDir,owner,id});if(record)records.push(record);}
  return records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
async function deleteCharacterUnlocked({dataDir,owner,id}){
  const dir=ownerDir(dataDir,owner),file=path.join(dir,safeId(id)+".json");
  let names=[];try{names=await readdir(dir);}catch(error){if(error?.code!=="ENOENT")throw error;}
  for(const name of names){if(name===id+".reference.png"||name===id+".reference.jpg"||name===id+".reference.webp"||new RegExp("^"+id+"\\.v\\d{8}\\.reference\\.(png|jpg|webp)$").test(name))await rm(path.join(dir,name),{force:true});}
  await rm(file,{force:true});await rm(path.join(dir,"versions",safeId(id)),{recursive:true,force:true});return {id,deleted:true};
}


export async function listCharacterVersions({dataDir,owner,id}){
  const base=ownerDir(dataDir,owner),safe=safeId(id);
  const dir=path.join(base,"versions",safe);
  let names=[];try{names=await readdir(dir);}catch(error){if(error?.code==="ENOENT")return [];throw error;}
  const versions=[];
  for(const name of names){if(!/^\d{8}\.json$/.test(name))continue;const version=Number(name.slice(0,8));const record=await getCharacterVersion({dataDir,owner,id:safe,version});if(record)versions.push({version:record.version,updatedAt:record.updatedAt,name:record.character.name});}
  return versions.sort((a,b)=>a.version-b.version);
}
export async function getCharacterVersion({dataDir,owner,id,version}){
  const safe=safeId(id);
  if(!Number.isSafeInteger(version)||version<1)throw new Error("Invalid character version.");
  const file=path.join(ownerDir(dataDir,owner),"versions",safe,String(version).padStart(8,"0")+".json");
  try{const record=JSON.parse(await readFile(file,"utf8"));if(record.owner!==owner||record.id!==safe||record.version!==version)throw new Error("Character version ownership or identity mismatch.");return record;}
  catch(error){if(error?.code==="ENOENT")return null;throw error;}
}

export async function deleteCharacter(args){
  const key=path.join(ownerDir(args.dataDir,args.owner),safeId(args.id));
  return withWriteLock(key,()=>deleteCharacterUnlocked(args));
}

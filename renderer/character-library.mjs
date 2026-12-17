import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { validateCharacterSpec } from "./generic-character.mjs";

const SAFE_ID=/^[a-z0-9_-]{1,64}$/i;
function safeOwner(owner){if(typeof owner!=="string"||!owner.trim()||owner.length>512)throw new Error("Invalid character-library owner.");return owner;}
function safeId(id){if(typeof id!=="string"||!SAFE_ID.test(id))throw new Error("Invalid character ID.");return id;}
function ownerDir(root,owner){const key=createHash("sha256").update(safeOwner(owner)).digest("hex");return path.join(path.resolve(root),"characters",key);}
export async function saveCharacter({dataDir,owner,character,metadata={},referenceImageDataUrl}){
  const spec=validateCharacterSpec(character), id=safeId(spec.id), dir=ownerDir(dataDir,owner);
  await mkdir(dir,{recursive:true});
  const previous=await getCharacter({dataDir,owner,id});
  let referenceImageFile=previous?.metadata?.referenceImageFile??null;
  if(typeof referenceImageDataUrl==="string"){
    const match=referenceImageDataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if(!match)throw new Error("Reference image must be a PNG, JPEG or WebP data URL.");
    const bytes=Buffer.from(match[2],"base64");if(!bytes.length||bytes.length>5*1024*1024)throw new Error("Reference image must be no larger than 5 MiB.");
    const extension=match[1]==="jpeg"?"jpg":match[1];referenceImageFile=id+".reference."+extension;
    const imageTemp=path.join(dir,referenceImageFile+"."+randomUUID()+".tmp");await writeFile(imageTemp,bytes,{mode:0o600});await rename(imageTemp,path.join(dir,referenceImageFile));
  }
  const record={id,owner,version:Number.isInteger(metadata.version)&&metadata.version>0?metadata.version:(previous?.version??0)+1,character:spec,metadata:{sourceUrls:Array.isArray(metadata.sourceUrls)?metadata.sourceUrls.filter(v=>typeof v==="string").slice(0,30):[],license:typeof metadata.license==="string"?metadata.license.slice(0,300):"unknown",referenceAssetId:typeof metadata.referenceAssetId==="string"?metadata.referenceAssetId.slice(0,128):null,referenceImageFile},updatedAt:new Date().toISOString()};
  const target=path.join(dir,id+".json"), temp=target+"."+randomUUID()+".tmp";
  await writeFile(temp,JSON.stringify(record,null,2),{encoding:"utf8",mode:0o600});
  await rename(temp,target);
  return record;
}
export async function getCharacter({dataDir,owner,id}){
  const file=path.join(ownerDir(dataDir,owner),safeId(id)+".json");
  try{const record=JSON.parse(await readFile(file,"utf8"));if(record.owner!==owner)throw new Error("Character ownership mismatch.");return record;}
  catch(error){if(error?.code==="ENOENT")return null;throw error;}
}
export async function listCharacters({dataDir,owner}){
  const dir=ownerDir(dataDir,owner);await mkdir(dir,{recursive:true});
  const names=await readdir(dir);const records=[];
  for(const name of names){if(!name.endsWith(".json")||!SAFE_ID.test(name.slice(0,-5)))continue;const record=await getCharacter({dataDir,owner,id:name.slice(0,-5)});if(record)records.push(record);}
  return records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
export async function deleteCharacter({dataDir,owner,id}){
  const record=await getCharacter({dataDir,owner,id});
  const dir=ownerDir(dataDir,owner),file=path.join(dir,safeId(id)+".json");
  if(record?.metadata?.referenceImageFile&&record.metadata.referenceImageFile===id+".reference.png"||record?.metadata?.referenceImageFile===id+".reference.jpg"||record?.metadata?.referenceImageFile===id+".reference.webp")await rm(path.join(dir,record.metadata.referenceImageFile),{force:true});
  await rm(file,{force:true});return {id,deleted:true};
}

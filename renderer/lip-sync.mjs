import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

function run(command,args,timeoutMs=120000){return new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:["ignore","ignore","pipe"]});let stderr="";const timer=setTimeout(()=>{child.kill("SIGKILL");reject(new Error("Lip-sync process timed out."));},timeoutMs);child.stderr.on("data",c=>stderr=(stderr+c.toString()).slice(-4000));child.on("error",e=>{clearTimeout(timer);reject(new Error("Rhubarb lip-sync binary is unavailable: "+e.message));});child.on("close",code=>{clearTimeout(timer);code===0?resolve():reject(new Error("Rhubarb exited "+code+": "+stderr));});});}
export async function createLipSyncCues({audioPath,dialogue="",language="English",rhubarbBin=process.env.RHUBARB_BIN||"rhubarb",ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg",outputDir=tmpdir()}={}){
 if(typeof audioPath!=="string"||!path.isAbsolute(audioPath))throw new Error("Lip-sync requires an absolute local audio path.");
 const dir=await mkdtemp(path.join(outputDir,"klassyfic-lipsync-"));
 try{
  const wav=path.join(dir,"dialogue.wav");
  await run(ffmpegBin,["-y","-i",audioPath,"-ac","1","-ar","16000",wav]);
  const languageMode=language==="English"?"pocketSphinx":"phonetic";\n  const output=path.join(dir,"mouth-cues.json"),args=["-r",languageMode,"-f","json","-o",output,wav];
  if(typeof dialogue==="string"&&dialogue.trim()){const dialogFile=path.join(dir,"dialogue.txt");await writeFile(dialogFile,dialogue.slice(0,10000),"utf8");args.push("--dialogFile",dialogFile);}
  await run(rhubarbBin,args);
  const parsed=JSON.parse(await readFile(output,"utf8"));
  const cues=(Array.isArray(parsed.mouthCues)?parsed.mouthCues:[]).map(c=>({start:Number(c.start),end:Number(c.end),shape:String(c.value||"X")})).filter(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&/^[A-HX]$/.test(c.shape));
  return {cues,provider:"rhubarb-local",languageMode,count:cues.length};
 }finally{await rm(dir,{recursive:true,force:true});}
}

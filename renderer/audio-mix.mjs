import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

function run(command,args,timeoutMs=180000){return new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:["ignore","ignore","pipe"]});let stderr="";const timer=setTimeout(()=>{child.kill("SIGKILL");reject(new Error("Audio mix timed out."));},timeoutMs);child.stderr.on("data",chunk=>stderr=(stderr+chunk.toString()).slice(-5000));child.on("error",error=>{clearTimeout(timer);reject(new Error(command+" is unavailable: "+error.message));});child.on("close",code=>{clearTimeout(timer);code===0?resolve():reject(new Error(command+" exited "+code+": "+stderr));});});}
export async function mixDialogueTracks({tracks,outputDir=tmpdir(),ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg"}={}){
 if(!Array.isArray(tracks)||tracks.length<1||tracks.length>4)throw new Error("Dialogue mixing requires 1 to 4 speaker tracks.");
 const dir=await mkdtemp(path.join(outputDir,"klassyfic-dialogue-mix-"));
 try{
  const inputs=[],filters=[];
  for(let i=0;i<tracks.length;i++){
   const track=tracks[i];if(typeof track.audioBase64!=="string"||track.audioBase64.length>20*1024*1024)throw new Error("Speaker audio is missing or too large.");
   const bytes=Buffer.from(track.audioBase64,"base64");if(!bytes.length||bytes.length>15*1024*1024)throw new Error("Speaker audio decoded empty or exceeded the size limit.");
   const extension=track.mimeType==="audio/wav"?"wav":"mp3",file=path.join(dir,"speaker-"+i+"."+extension);
   await writeFile(file,bytes);inputs.push(file);
   const delay=Math.round(Math.max(0,Math.min(180,Number.isFinite(track.startSeconds)?track.startSeconds:0))*1000);
   filters.push("["+i+":a]adelay="+delay+"|"+delay+",aresample=44100,volume=1[a"+i+"]");
  }
  const output=path.join(dir,"dialogue-mix.mp3");
  const labels=tracks.map((_,i)=>"[a"+i+"]").join("");
  const filter=filters.join(";")+";"+labels+"amix=inputs="+tracks.length+":duration=longest:dropout_transition=0,alimiter=limit=0.95[out]";
  const args=["-y"];for(const file of inputs)args.push("-i",file);
  args.push("-filter_complex",filter,"-map","[out]","-codec:a","libmp3lame","-q:a","3",output);
  await run(ffmpegBin,args);
  const bytes=await readFile(output);if(!bytes.length)throw new Error("FFmpeg produced an empty dialogue mix.");
  return {bytes,mimeType:"audio/mpeg",provider:"ffmpeg-local-mix",trackCount:tracks.length};
 }finally{await rm(dir,{recursive:true,force:true});}
}

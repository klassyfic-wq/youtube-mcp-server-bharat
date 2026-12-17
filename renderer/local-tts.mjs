import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

async function synthesizeIndicParler({text,language,style="default",description}){
 const base=process.env.INDIC_TTS_API_URL;
 if(!base)throw new Error("INDIC_TTS_API_URL is not configured.");
 const langMap={Marathi:"mr-IN",Hindi:"hi-IN",English:"en-IN"};
 const lang=langMap[language];if(!lang)throw new Error("Unsupported Indic TTS language: "+language);
 const headers={"Content-Type":"application/json",...(process.env.INDIC_TTS_API_KEY?{"X-API-Key":process.env.INDIC_TTS_API_KEY}:{})};
 const submit=await fetch(new URL("/batch/synthesize",base),{method:"POST",headers,body:JSON.stringify({text,lang,style,...(typeof description==="string"&&description.trim()?{description:description.trim().slice(0,300)}:{})}),signal:AbortSignal.timeout(30000)});
 if(!submit.ok)throw new Error("Self-hosted Indic TTS submit failed: HTTP "+submit.status);
 const queued=await submit.json();if(typeof queued.job_id!=="string")throw new Error("Indic TTS did not return a batch job ID.");
 const deadline=Date.now()+240000;let wait=1000;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,wait));
  const status=await fetch(new URL("/batch/status/"+encodeURIComponent(queued.job_id),base),{headers,signal:AbortSignal.timeout(20000)});
  if(!status.ok)throw new Error("Self-hosted Indic TTS status failed: HTTP "+status.status);
  const result=await status.json();
  if(result.status==="completed"){
   if(typeof result.audio_b64!=="string")throw new Error("Indic TTS completed without audio.");
   const bytes=Buffer.from(result.audio_b64,"base64");if(!bytes.length||bytes.length>15*1024*1024)throw new Error("Indic TTS audio is empty or exceeds the private artifact limit.");
   return {bytes,mimeType:"audio/wav",provider:"indic-parler-self-hosted",voiceModel:lang,latencyMs:result.latency_ms};
  }
  if(result.status==="failed")throw new Error("Self-hosted Indic TTS failed: "+String(result.error_message||"unknown error").slice(0,500));
  wait=Math.min(wait*1.5,8000);
 }
 throw new Error("Self-hosted Indic TTS timed out after 4 minutes.");
}
function execute(command,args,{input,timeoutMs=90000}={}){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,args,{stdio:["pipe","ignore","pipe"]});let stderr="";
  const timer=setTimeout(()=>{child.kill("SIGKILL");reject(new Error(command+" timed out."));},timeoutMs);
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk.toString()).slice(-5000);});
  child.on("error",error=>{clearTimeout(timer);reject(new Error(command+" is unavailable: "+error.message));});
  child.on("close",code=>{clearTimeout(timer);code===0?resolve():reject(new Error(command+" exited "+code+": "+stderr));});
  child.stdin.end(input);
 });
}
export async function synthesizeLocalSpeech({text,voiceModel,language,style="default",description,outputDir=tmpdir(),piperBin=process.env.PIPER_BIN||"piper",ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg"}={}){
 if(typeof text!=="string"||!text.trim()||text.length>5000)throw new Error("TTS text must contain 1 to 5000 characters.");
 if(process.env.INDIC_TTS_API_URL){return synthesizeIndicParler({text,language,style,description});}
 const model=voiceModel||process.env.PIPER_VOICE_MODEL;
 if(typeof model!=="string"||!path.isAbsolute(model))throw new Error("Local Piper voice model is not configured. Set PIPER_VOICE_MODEL to an absolute path; paid TTS fallback is disabled.");
 const prefixes={Marathi:["mr_IN-"],Hindi:["hi_IN-"],English:["en_US-","en_GB-"]};if(language&&prefixes[language]&&!prefixes[language].some(prefix=>path.basename(model).startsWith(prefix)))throw new Error("Configured Piper model does not match "+language+". Install a licensed "+language+" voice model; paid TTS fallback is disabled.");
 const dir=await mkdtemp(path.join(outputDir,"klassyfic-tts-"));
 try{
  const wav=path.join(dir,"speech.wav"),mp3=path.join(dir,"speech.mp3");
  await execute(piperBin,["--model",model,"--output_file",wav],{input:text,timeoutMs:120000});
  await execute(ffmpegBin,["-y","-i",wav,"-codec:a","libmp3lame","-q:a","3",mp3],{timeoutMs:120000});
  const bytes=await readFile(mp3);if(!bytes.length)throw new Error("Piper returned an empty audio file.");
  return {bytes,mimeType:"audio/mpeg",provider:"piper-local",voiceModel:path.basename(model)};
 }finally{await rm(dir,{recursive:true,force:true});}
}

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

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
export async function synthesizeLocalSpeech({text,voiceModel,language,outputDir=tmpdir(),piperBin=process.env.PIPER_BIN||"piper",ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg"}={}){
 if(typeof text!=="string"||!text.trim()||text.length>5000)throw new Error("TTS text must contain 1 to 5000 characters.");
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

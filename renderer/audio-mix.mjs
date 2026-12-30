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
   const track=tracks[i];
   if(typeof track.audioBase64!=="string"||track.audioBase64.length>Math.ceil(4*1024*1024/3)*4||track.audioBase64.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(track.audioBase64))throw new Error("Speaker audio must be canonical Base64 within the 4 MiB limit.");
   const bytes=Buffer.from(track.audioBase64,"base64");
   if(!bytes.length||bytes.length>4*1024*1024||bytes.toString("base64")!==track.audioBase64)throw new Error("Speaker audio decoded empty, invalid or exceeded the size limit.");
   const startSeconds=track.startSeconds===undefined?0:track.startSeconds;if(!Number.isFinite(startSeconds)||startSeconds<0||startSeconds>30)throw new Error("Speaker audio startSeconds must be between 0 and 30.");
   const isWav=track.mimeType==="audio/wav"&&bytes.length>=12&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WAVE";
   const isMp3=track.mimeType==="audio/mpeg"&&bytes.length>=3&&(bytes.toString("ascii",0,3)==="ID3"||(bytes[0]===255&&(bytes[1]&224)===224));
   if(!isWav&&!isMp3)throw new Error("Speaker audio MIME type does not match a supported WAV or MP3 file.");
   const extension=isWav?"wav":"mp3",file=path.join(dir,"speaker-"+i+"."+extension);
   await writeFile(file,bytes);inputs.push(file);
   const delay=Math.round(startSeconds*1000);
   filters.push("["+i+":a]adelay="+delay+":all=1,aresample=44100,volume=1[a"+i+"]");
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

const SOUND_ROLES = new Set(["dialogue","music","ambience","sfx"]);
export async function mixSoundscapeTracks({tracks,outputDir=tmpdir(),ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg",ducking=true,duckingSettings={}}={}) {
 if(!Array.isArray(tracks)||tracks.length<1||tracks.length>12)throw new Error("Soundscape mixing requires 1 to 12 tracks.");
 if(!tracks.some(track=>track?.role==="dialogue"))throw new Error("Soundscape mixing requires at least one dialogue track.");
 const ratio=duckingSettings.ratio??8,attackMs=duckingSettings.attackMs??18,releaseMs=duckingSettings.releaseMs??420,thresholdDb=duckingSettings.thresholdDb??-29;
 if(!Number.isFinite(ratio)||ratio<1||ratio>20||!Number.isFinite(attackMs)||attackMs<1||attackMs>1000||!Number.isFinite(releaseMs)||releaseMs<20||releaseMs>3000||!Number.isFinite(thresholdDb)||thresholdDb < -60||thresholdDb > -6)throw new Error("Dialogue ducking settings are outside supported limits.");
 const threshold=Math.pow(10,thresholdDb/20);
 const dir=await mkdtemp(path.join(outputDir,"klassyfic-soundscape-"));
 try{
  const inputs=[],filters=[],dialogue=[],beds=[],effects=[];
  for(let i=0;i<tracks.length;i++){
   const track=tracks[i];
   if(!track||!SOUND_ROLES.has(track.role)||typeof track.audioBase64!=="string"||
      track.audioBase64.length>Math.ceil(8*1024*1024/3)*4||track.audioBase64.length%4!==0||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(track.audioBase64))
     throw new Error("Soundscape track is invalid or exceeds the encoded size limit.");
   const bytes=Buffer.from(track.audioBase64,"base64");
   if(!bytes.length||bytes.length>8*1024*1024||bytes.toString("base64")!==track.audioBase64)throw new Error("Soundscape track decoded empty or invalid.");
   const isWav=track.mimeType==="audio/wav"&&bytes.length>=12&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WAVE";
   const isMp3=track.mimeType==="audio/mpeg"&&bytes.length>=3&&(bytes.toString("ascii",0,3)==="ID3"||(bytes[0]===255&&(bytes[1]&224)===224));
   if(!isWav&&!isMp3)throw new Error("Soundscape track MIME type does not match a supported WAV or MP3 file.");
   const start=track.startSeconds??0,gain=track.gainDb??0;
   const fadeIn=track.fadeInSeconds??0,fadeOut=track.fadeOutSeconds??0,duration=track.durationSeconds;
   if(!Number.isFinite(start)||start<0||start>3600||!Number.isFinite(gain)||gain < -36||gain>12)throw new Error("Soundscape timing or gain is outside safe limits.");
   if(!Number.isFinite(fadeIn)||fadeIn<0||fadeIn>30||!Number.isFinite(fadeOut)||fadeOut<0||fadeOut>30)throw new Error("Soundscape fade durations must be between 0 and 30 seconds.");
   if(fadeOut>0&&(!Number.isFinite(duration)||duration<=0||fadeOut>duration))throw new Error("A soundscape fade-out requires a duration at least as long as the fade.");
   if(Number.isFinite(duration)&&(duration<=0||duration>3600))throw new Error("Soundscape duration must be between 0 and 3600 seconds.");
   if(Number.isFinite(duration)&&fadeIn>duration)throw new Error("A soundscape fade-in cannot exceed the configured track duration.");
   const file=path.join(dir,"track-"+i+(isWav?".wav":".mp3"));await writeFile(file,bytes);inputs.push(file);
   const label="s"+i,delay=Math.round(start*1000),trackFilters=["aresample=48000"];
   if(Number.isFinite(duration))trackFilters.push("atrim=duration="+Number(duration.toFixed(3)));
   trackFilters.push("asetpts=PTS-STARTPTS","volume="+gain+"dB");
   if(fadeIn>0)trackFilters.push("afade=t=in:st=0:d="+fadeIn);
   if(fadeOut>0)trackFilters.push("afade=t=out:st="+Number((duration-fadeOut).toFixed(3))+":d="+fadeOut);
   trackFilters.push("adelay="+delay+":all=1");
   filters.push("["+i+":a]"+trackFilters.join(",")+"["+label+"]");
   if(track.role==="dialogue")dialogue.push("["+label+"]");
   else if(track.role==="sfx")effects.push("["+label+"]");
   else beds.push("["+label+"]");
  }
  const parts=[];
  const combine=(labels,name)=>{if(labels.length===1){parts.push(labels[0]+ "anull["+name+"]");return;}parts.push(labels.join("")+"amix=inputs="+labels.length+":duration=longest:dropout_transition=0["+name+"]");};
  combine(dialogue,"dialogue");
  if(beds.length)combine(beds,"bed");
  if(effects.length)combine(effects,"effects");
  const mixInputs=["[dialogue]"];
  if(beds.length){
   if(ducking){parts.push("[bed][dialogue]sidechaincompress=threshold="+threshold.toFixed(6)+":ratio="+ratio+":attack="+attackMs+":release="+releaseMs+"[duckedbed]");mixInputs.push("[duckedbed]");}
   else mixInputs.push("[bed]");
  }
  if(effects.length)mixInputs.push("[effects]");
  parts.push(mixInputs.join("")+"amix=inputs="+mixInputs.length+":duration=longest:dropout_transition=0,alimiter=limit=0.95[out]");
  const output=path.join(dir,"soundscape-mix.mp3"),args=["-y"];
  for(const file of inputs)args.push("-i",file);
  args.push("-filter_complex",filters.concat(parts).join(";"),"-map","[out]","-codec:a","libmp3lame","-q:a","2",output);
  await run(ffmpegBin,args,240000);
  const bytes=await readFile(output);if(!bytes.length)throw new Error("FFmpeg produced an empty soundscape mix.");
  return {bytes,mimeType:"audio/mpeg",provider:"ffmpeg-soundscape-mix",trackCount:tracks.length,ducking:ducking&&beds.length>0,duckingSettings:{ratio,attackMs,releaseMs,thresholdDb},fadeTrackCount:tracks.filter(track=>(track.fadeInSeconds??0)>0||(track.fadeOutSeconds??0)>0).length};
 }finally{await rm(dir,{recursive:true,force:true});}
}

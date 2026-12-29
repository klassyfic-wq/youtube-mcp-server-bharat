import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

export async function cloudRunIdentityToken(audience){
 const metadataUrl=new URL("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity");
 metadataUrl.search=new URLSearchParams({audience,format:"full"}).toString();
 const response=await fetch(metadataUrl,{headers:{"Metadata-Flavor":"Google"},signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw new Error("Could not obtain Cloud Run identity token for private Indic TTS.");
 const token=(await response.text()).trim();
 if(token.split(".").length!==3)throw new Error("Cloud Run metadata returned an invalid identity token.");
 return token;
}
async function synthesizeMithi({text,language,voiceModel}){
 const base=process.env.MITHI_TTS_API_URL;
 const apiKey=process.env.MITHI_TTS_API_KEY;
 if(!base)throw new Error("MITHI_TTS_API_URL is not configured.");
 if(!apiKey)throw new Error("MITHI_TTS_API_KEY is not configured; refusing unauthenticated Mithi requests.");
 let serviceUrl;
 try{serviceUrl=new URL(base);}catch{throw new Error("MITHI_TTS_API_URL must be a valid HTTPS URL.");}
 if(serviceUrl.protocol!=="https:"||serviceUrl.username||serviceUrl.password||serviceUrl.search||serviceUrl.hash)throw new Error("MITHI_TTS_API_URL must be a clean HTTPS URL without credentials, query or fragment.");
 const langMap={Marathi:"mr",Hindi:"hi",English:"en"};
 const lang=langMap[language];if(!lang)throw new Error("Unsupported Mithi TTS language: "+language);
 const voices=new Set(["satvik","anirban","nakul","vasant","siddhant","charvi","ahana","vaidehi","malini","jahnavi"]);
 const voice=voices.has(voiceModel)?voiceModel:(process.env.MITHI_TTS_VOICE||"charvi");
 if(!voices.has(voice))throw new Error("MITHI_TTS_VOICE must be one of the supported Mithi voices.");
 const identityToken=await cloudRunIdentityToken(serviceUrl.origin);
 const response=await fetch(new URL("/synthesize",serviceUrl),{method:"POST",headers:{"Content-Type":"application/json","Accept":"audio/wav","X-API-Key":apiKey,"Authorization":"Bearer "+identityToken},body:JSON.stringify({text,lang,voice}),signal:AbortSignal.timeout(240000)});
 if(!response.ok)throw new Error("Mithi v2 Flash synthesis failed: HTTP "+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());
 if(!bytes.length||bytes.length>15*1024*1024)throw new Error("Mithi returned empty or oversized audio.");
 if(bytes.length<12||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WAVE")throw new Error("Mithi returned audio that is not a valid WAV file.");
 return {bytes,mimeType:"audio/wav",provider:"mithi-v2-flash",voiceModel:voice};
}

const EDGE_TTS_VOICES = Object.freeze({
  Marathi: Object.freeze({ female: "mr-IN-AarohiNeural", male: "mr-IN-ManoharNeural" }),
  Hindi: Object.freeze({ female: "hi-IN-SwaraNeural", male: "hi-IN-MadhurNeural" }),
  English: Object.freeze({ female: "en-IN-NeerjaNeural", male: "en-IN-PrabhatNeural" })
});
export function resolveEdgeTtsVoice(language, requestedVoice) {
  const voices = EDGE_TTS_VOICES[language];
  if (!voices) throw new Error("Edge TTS supports Marathi, Hindi and English only.");
  if (requestedVoice === undefined || requestedVoice === null || requestedVoice === "") return voices.female;
  if (requestedVoice !== voices.female && requestedVoice !== voices.male) throw new Error("The selected Edge TTS voice does not match the requested language.");
  return requestedVoice;
}
async function synthesizeEdgeTts({ text, language, voiceModel, style = "default", outputDir = tmpdir() }) {
  if (!language) throw new Error("Edge TTS requires an explicit Marathi, Hindi or English language.");
  if (!["default", "warm", "formal"].includes(style)) throw new Error("Unsupported Edge TTS voice style.");
  const voice = resolveEdgeTtsVoice(language, voiceModel);
  const binary = process.env.EDGE_TTS_BIN || "/opt/edge-tts/bin/edge-tts";
  const dir = await mkdtemp(path.join(outputDir, "klassyfic-edge-tts-"));
  try {
    const mp3 = path.join(dir, "speech.mp3");
    const srt = path.join(dir, "speech.srt");
    const rate = style === "warm" ? "-3%" : style === "formal" ? "-2%" : "+0%";
    await execute(binary, ["--no-progress", "--voice", voice, "--rate=" + rate, "--write-media", mp3, "--write-subtitles", srt, "--text", text], { timeoutMs: 180000 });
    const bytes = await readFile(mp3);
    if (!bytes.length || bytes.length > 15 * 1024 * 1024) throw new Error("Edge TTS returned empty or oversized MP3 audio.");
    if (bytes.length < 3 || !(bytes.toString("ascii", 0, 3) === "ID3" || (bytes[0] === 255 && (bytes[1] & 224) === 224))) throw new Error("Edge TTS returned audio that is not a valid MP3 file.");
    const subtitles = await readFile(srt, "utf8").catch(() => "");
    return { bytes, mimeType: "audio/mpeg", provider: "edge-tts", voiceModel: voice, subtitles };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function submitIndicParlerSpeech({text,language,style="default",description}={}) {
 if(typeof text!=="string"||!text.trim()||text.length>5000)throw new Error("TTS text must contain 1 to 5000 characters.");
 const base=process.env.INDIC_TTS_API_URL,apiKey=process.env.INDIC_TTS_API_KEY;
 if(!base||!apiKey)throw new Error("Asynchronous speech requires the self-hosted Indic Parler service and API key.");
 let serviceUrl;try{serviceUrl=new URL(base);}catch{throw new Error("INDIC_TTS_API_URL must be a valid HTTPS URL.");}
 if(serviceUrl.protocol!=="https:"||serviceUrl.username||serviceUrl.password||serviceUrl.search||serviceUrl.hash)throw new Error("INDIC_TTS_API_URL must be a clean HTTPS URL.");
 const langMap={Marathi:"mr-IN",Hindi:"hi-IN",English:"en-IN"},lang=langMap[language];
 if(!lang)throw new Error("Unsupported Indic TTS language: "+language);
 if(!["default","warm","formal"].includes(style))throw new Error("Unsupported Indic TTS voice style.");
 const identityToken=await cloudRunIdentityToken(serviceUrl.origin);
 const response=await fetch(new URL("/batch/synthesize",serviceUrl),{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json","X-API-Key":apiKey,"Authorization":"Bearer "+identityToken},body:JSON.stringify({text,lang,style,...(typeof description==="string"&&description.trim()?{description:description.trim().slice(0,300)}:{})}),signal:AbortSignal.timeout(30000)});
 if(!response.ok){
  let detail="";
  try{
   detail=(await response.text()).replace(/Bearer\s+\S+/gi,"Bearer [redacted]").replace(/[\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").trim().slice(0,300);
  }catch{}
  throw new Error("Self-hosted Indic TTS submit failed: HTTP "+response.status+(detail?"; response: "+detail:""));
 }
 const queued=await response.json();
 if(typeof queued.job_id!=="string"||!/^batch_[A-Za-z0-9_-]{1,120}$/.test(queued.job_id))throw new Error("Indic TTS returned an invalid batch job ID.");
 return {batchId:queued.job_id,provider:"indic-parler-self-hosted",language:lang,status:"queued"};
}
export async function getIndicParlerSpeechStatus({batchId}={}) {
 if(typeof batchId!=="string"||!/^batch_[A-Za-z0-9_-]{1,120}$/.test(batchId))throw new Error("Invalid Indic TTS batch ID.");
 const base=process.env.INDIC_TTS_API_URL,apiKey=process.env.INDIC_TTS_API_KEY;
 if(!base||!apiKey)throw new Error("Self-hosted Indic Parler service is not configured.");
 const serviceUrl=new URL(base);
 if(serviceUrl.protocol!=="https:"||serviceUrl.username||serviceUrl.password||serviceUrl.search||serviceUrl.hash)throw new Error("INDIC_TTS_API_URL must be a clean HTTPS URL.");
 const identityToken=await cloudRunIdentityToken(serviceUrl.origin);
 const response=await fetch(new URL("/batch/status/"+encodeURIComponent(batchId),serviceUrl),{headers:{"Accept":"application/json","X-API-Key":apiKey,"Authorization":"Bearer "+identityToken},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error("Self-hosted Indic TTS status failed: HTTP "+response.status);
 const result=await response.json();
 if(result.status==="failed")throw new Error("Self-hosted Indic TTS failed: "+String(result.error_message||"unknown error").slice(0,500));
 if(result.status!=="completed")return {status:result.status};
 if(typeof result.audio_b64!=="string"||result.audio_b64.length>Math.ceil(15*1024*1024/3)*4||result.audio_b64.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(result.audio_b64))throw new Error("Indic TTS returned invalid or oversized audio data.");
 const bytes=Buffer.from(result.audio_b64,"base64");
 if(!bytes.length||bytes.length>15*1024*1024||bytes.toString("base64")!==result.audio_b64||bytes.length<12||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WAVE")throw new Error("Indic TTS returned invalid WAV audio.");
 return {status:"completed",audioBase64:result.audio_b64,mimeType:"audio/wav",provider:"indic-parler-self-hosted",latencyMs:result.latency_ms};
}
async function synthesizeIndicParler({text,language,style="default",description}){
 const base=process.env.INDIC_TTS_API_URL;
 const apiKey=process.env.INDIC_TTS_API_KEY;
 if(!base)throw new Error("INDIC_TTS_API_URL is not configured.");
 if(!apiKey)throw new Error("INDIC_TTS_API_KEY is not configured; refusing unauthenticated TTS requests.");
 let serviceUrl;
 try{serviceUrl=new URL(base);}catch{throw new Error("INDIC_TTS_API_URL must be a valid HTTPS URL.");}
 if(serviceUrl.protocol!=="https:"||serviceUrl.username||serviceUrl.password||serviceUrl.search||serviceUrl.hash)throw new Error("INDIC_TTS_API_URL must be a clean HTTPS URL without credentials, query or fragment.");
 const langMap={Marathi:"mr-IN",Hindi:"hi-IN",English:"en-IN"};
 const lang=langMap[language];if(!lang)throw new Error("Unsupported Indic TTS language: "+language);
 if(!["default","warm","formal"].includes(style))throw new Error("Unsupported Indic TTS voice style.");
 const identityToken=await cloudRunIdentityToken(serviceUrl.origin);
 const headers={"Content-Type":"application/json","Accept":"application/json","X-API-Key":apiKey,"Authorization":"Bearer "+identityToken};
 const submit=await fetch(new URL("/batch/synthesize",serviceUrl),{method:"POST",headers,body:JSON.stringify({text,lang,style,...(typeof description==="string"&&description.trim()?{description:description.trim().slice(0,300)}:{})}),signal:AbortSignal.timeout(30000)});
 if(!submit.ok){
  let detail="";
  try{
   detail=(await submit.text()).replace(/Bearer\s+\S+/gi,"Bearer [redacted]").replace(/[\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").trim().slice(0,300);
  }catch{}
  throw new Error("Self-hosted Indic TTS submit failed: HTTP "+submit.status+(detail?"; response: "+detail:""));
 }
 const queued=await submit.json();if(typeof queued.job_id!=="string"||!/^batch_[A-Za-z0-9_-]{1,120}$/.test(queued.job_id))throw new Error("Indic TTS returned an invalid batch job ID.");
 // The self-hosted Parler model can take several minutes on CPU. Its batch API
 // returns immediately and keeps the job alive independently; poll within the
 // renderer Cloud Run Job's 90-minute execution budget instead of abandoning it
 // after four minutes while inference is still running.
 const deadline=Date.now()+30*60*1000;let wait=1000;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,wait));
  const status=await fetch(new URL("/batch/status/"+encodeURIComponent(queued.job_id),serviceUrl),{headers,signal:AbortSignal.timeout(20000)});
  if(!status.ok)throw new Error("Self-hosted Indic TTS status failed: HTTP "+status.status);
  const result=await status.json();
  if(result.status==="completed"){
   if(typeof result.audio_b64!=="string"||result.audio_b64.length>Math.ceil(15*1024*1024/3)*4||result.audio_b64.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(result.audio_b64))throw new Error("Indic TTS returned invalid or oversized audio data.");
   const bytes=Buffer.from(result.audio_b64,"base64");
   if(!bytes.length||bytes.length>15*1024*1024||bytes.toString("base64")!==result.audio_b64)throw new Error("Indic TTS audio is empty, invalid or exceeds the private artifact limit.");
   if(bytes.length<12||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WAVE")throw new Error("Indic TTS returned audio that is not a valid WAV file.");
   return {bytes,mimeType:"audio/wav",provider:"indic-parler-self-hosted",voiceModel:lang,latencyMs:result.latency_ms};
  }
  if(result.status==="failed")throw new Error("Self-hosted Indic TTS failed: "+String(result.error_message||"unknown error").slice(0,500));
  if(!["queued","pending","processing","running"].includes(result.status))throw new Error("Self-hosted Indic TTS returned an unknown job state.");
  wait=Math.min(wait*1.5,8000);
 }
 throw new Error("Self-hosted Indic TTS timed out after 30 minutes.");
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
export async function synthesizeLocalSpeech({text,voiceModel,language,style="default",description,provider,outputDir=tmpdir(),piperBin=process.env.PIPER_BIN||"piper",ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg"}={}){
 if(typeof text!=="string"||!text.trim()||text.length>5000)throw new Error("TTS text must contain 1 to 5000 characters.");
 if(provider==="edge-tts")return synthesizeEdgeTts({text,language,voiceModel,style,outputDir});
 if(provider==="indic-parler")return synthesizeIndicParler({text,language,style,description});
 if(provider!==undefined&&provider!=="auto")throw new Error("Unsupported TTS provider selection.");
 if(process.env.MITHI_TTS_API_URL){return synthesizeMithi({text,language,voiceModel});}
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

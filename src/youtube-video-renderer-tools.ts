import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Props } from "./utils.ts";
import { callAiProvider, type AiProviderEnv } from "./ai-provider.ts";

type RendererEnv = Env & AiProviderEnv & {
  MEDIA_BASE_URL?: string;
  RENDERER_API_URL?: string;
  RENDERER_API_KEY?: string;
  TTS_API_URL?: string;
  TTS_API_KEY?: string;
};
type Job = { jobId: string; userId: string; stage: string; artifacts: Record<string,string>; updatedAt: string; revision?: number };
type Track = { sceneNumber: number; startSeconds: number; durationSeconds: number; audioArtifactRef?: string; imageArtifactRef?: string; googleFlowAssetPath?: string; [key: string]: unknown };
type Manifest = { jobId: string; aspectRatio: string; voiceoverTracks: Track[]; subtitles: { format: string; content: string }; [key: string]: unknown };
function getTrackCast(track:Track):Array<Record<string,unknown>>{
  const sceneSpec=track.sceneSpec&&typeof track.sceneSpec==="object"?track.sceneSpec as Record<string,unknown>:null;
  const cast=sceneSpec&&Array.isArray(sceneSpec.characters)?sceneSpec.characters as Array<Record<string,unknown>>:Array.isArray(track.actors)?track.actors as Array<Record<string,unknown>>:[];
  const characterSpec=track.characterSpec&&typeof track.characterSpec==="object"?track.characterSpec as Record<string,unknown>:null;
  const leadId=typeof characterSpec?.id==="string"&&/^[a-z0-9_-]{1,64}$/i.test(characterSpec.id)?characterSpec.id:"lead";
  const leadPresent=cast.some(actor=>actor.id===leadId||actor.id==="lead"||actor.character&&typeof actor.character==="object"&&(actor.character as Record<string,unknown>).id===leadId);
  if(characterSpec&&!leadPresent)return [{id:leadId,character:characterSpec,dialogue:track.narrationText,action:track.characterAction,expression:track.characterExpression,mouthCues:track.mouthCues,isLeadRig:true},...cast];
  return cast;
}
const ScenePatchSchema = z.object({
  narrationText:z.string().trim().min(1).max(1000).optional(),
  onScreenText:z.string().max(200).optional(),
  durationSeconds:z.number().int().min(3).max(30).optional(),
  characterAction:z.enum(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]).optional(),
  characterExpression:z.enum(["happy","sad","surprised","angry","thinking","neutral"]).optional(),
  characterSpec:z.record(z.string(),z.unknown()).optional(),
  rigProfile:z.enum(["stylized","chibi","heroic","athletic","long-limbed","miniature"]).optional(),
  lookPreset:z.enum(["cinematic","warm","night","magic","studio","dramatic","softbox","golden-hour"]).optional(),
  particleEffect:z.enum(["none","magic","sparkles","dust","rain"]).optional(),
  renderFx:z.object({motionBlur:z.boolean().optional(),motionBlurShutter:z.number().min(0).max(1).optional(),useHdri:z.boolean().optional(),hdriPath:z.string().max(1024).optional(),hdriStrength:z.number().min(0).max(5).optional(),hdriRotation:z.number().min(-360).max(360).optional(),softShadowScale:z.number().min(0.25).max(3).optional(),materialDetail:z.object({scale:z.number().min(0.25).max(3).optional(),normalStrength:z.number().min(0).max(2).optional(),roughnessVariation:z.number().min(0).max(0.5).optional(),normalMapPath:z.string().max(1024).optional(),normalMapStrength:z.number().min(0).max(2).optional(),roughnessMapPath:z.string().max(1024).optional()}).optional(),renderQuality:z.object({samples:z.number().int().min(12).max(128).optional(),denoise:z.boolean().optional(),adaptiveSampling:z.boolean().optional(),noiseThreshold:z.number().min(0.005).max(0.1).optional()}).optional(),ambientOcclusion:z.object({strength:z.number().min(0).max(0.65).optional(),distance:z.number().min(0.02).max(2).optional()}).optional(),particles:z.object({count:z.number().int().min(4).max(100).optional(),speed:z.number().min(0.1).max(4).optional(),wind:z.number().min(-2).max(2).optional(),drag:z.number().min(0).max(3).optional(),restitution:z.number().min(0).max(0.9).optional()}).optional(),volumetricDensity:z.number().min(0).max(0.08).optional(),volumetricAnisotropy:z.number().min(-0.8).max(0.8).optional(),volumetricEmission:z.number().min(0).max(2).optional(),terrain:z.object({enabled:z.boolean().optional(),strength:z.number().min(0).max(1.5).optional(),scale:z.number().min(0.15).max(8).optional(),detail:z.number().int().min(0).max(6).optional(),ridged:z.boolean().optional()}).optional(),suspension:z.object({enabled:z.boolean().optional(),stiffness:z.number().min(4).max(80).optional(),damping:z.number().min(0.2).max(18).optional(),wheelBase:z.number().min(1.2).max(4).optional(),trackWidth:z.number().min(0.8).max(2.5).optional(),travel:z.number().min(0.04).max(0.35).optional()}).optional(),colorGrade:z.object({exposure:z.number().min(-3).max(3).optional(),gamma:z.number().min(0.8).max(1.2).optional(),look:z.enum(["AgX - Medium High Contrast","AgX - High Contrast","AgX - Medium Low Contrast","AgX - Base Contrast"]).optional()}).optional()}).optional(),
  assetProvenance:z.array(z.record(z.string(),z.unknown())).max(64).optional(),
  sceneSpec:z.record(z.string(),z.unknown()).optional(),
  backgroundSpec:z.record(z.string(),z.unknown()).optional(),
  cameraCues:z.array(z.object({shot:z.enum(["wide","medium","close-up","over-shoulder","orbit","tracking"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),targetActorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i).optional()})).max(32).optional(),cameraPathCues:z.array(z.object({startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),waypoints:z.array(z.object({x:z.number().min(-20).max(20),y:z.number().min(-20).max(20),z:z.number().min(0.2).max(20),targetX:z.number().min(-20).max(20),targetY:z.number().min(-20).max(20),targetZ:z.number().min(-20).max(20),zoom:z.number().min(0.65).max(1.6).optional()})).min(2).max(12)})).max(12).optional(),armTargets:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),hand:z.enum(["left","right"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),targetX:z.number().min(-4).max(4),targetZ:z.number().min(0.25).max(4.8),poleX:z.number().min(-5).max(5).optional(),poleZ:z.number().min(0).max(6).optional()})).max(64).optional(),legTargets:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),leg:z.enum(["left","right"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),targetY:z.number().min(-3).max(3),targetZ:z.number().min(0.08).max(3.5),poleY:z.number().min(-5).max(5).optional(),poleZ:z.number().min(0).max(6).optional()})).max(64).optional(),leadGazeTarget:z.string().regex(/^(speaker|camera|[a-z0-9_-]{1,64})$/i).optional(),
  handCues:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),hand:z.enum(["left","right"]),pose:z.enum(["open","fist","point","grip","pinch","wave"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),fingerCurls:z.array(z.number().min(0).max(1)).length(5).optional()})).max(64).optional(),
  expressionCues:z.array(z.object({expression:z.enum(["happy","sad","surprised","angry","thinking","neutral"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional()})).max(64).optional(),
  subtitleSrt:z.string().min(1).max(200000).optional(),
  programmaticAudioMode:z.enum(["narration_with_music","music_only","silent"]).optional(),
});
export function canReviseVideoJob(jobStage:string,rendererStatus?:string):boolean{return jobStage==="review"||(jobStage==="render"&&rendererStatus==="failed");}
const jobKey = (u:string,j:string)=>`youtube:video-job:${u}:${j}`;
const manifestKey = (u:string,j:string)=>`youtube:video-media-manifest:${u}:${j}`;
const revisionKey = (u:string,j:string,r:number)=>`youtube:video-revision:${u}:${j}:${r}`;
const audioKey = (u:string,j:string,n:number)=>`youtube:video-audio:${u}:${j}:${n}`;
const soundscapeSourceKey = (u:string,j:string,n:number)=>`youtube:video-soundscape-source:${u}:${j}:${n}`;
const speakerAudioKey = (u:string,j:string,n:number,c:string)=>`youtube:video-speaker-audio:${u}:${j}:${n}:${c}`;
const pendingVoiceKey = (u:string,j:string,n:number,c:string)=>`youtube:video-pending-voice:${u}:${j}:${n}:${c||"narration"}`;
const imageKey = (u:string,j:string,n:number)=>`youtube:video-image:${u}:${j}:${n}`;
const previewGrantKey = (t:string)=>`youtube:video-preview-grant:${t}`;
const audioGrantKey = (t:string)=>`youtube:audio-download-grant:${t}`;
const imageGrantKey = (t:string)=>`youtube:image-download-grant:${t}`;
const shortsPreviewGrantKey = (t:string)=>`youtube:shorts-preview-grant:${t}`;
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
function formatSrtTime(seconds:number){const ms=Math.max(0,Math.round(seconds*1000));const h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),milli=ms%1000;return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")},${String(milli).padStart(3,"0")}`;}
function buildNarrationSrt(tracks:Track[]){let cursor=0;return [...tracks].sort((a,b)=>a.sceneNumber-b.sceneNumber).map((track,index)=>{const start=cursor,end=start+track.durationSeconds;cursor=end;return `${index+1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${String(track.narrationText??"").trim()}\n`;}).join("\n");}
function response(v:unknown){return{content:[{type:"text" as const,text:JSON.stringify(v,null,2)}]};}
function failure(e:unknown){console.error("Video renderer request failed:",e instanceof Error?e.message:"unknown error");return{content:[{type:"text" as const,text:e instanceof Error?e.message:"Video renderer request failed."}],isError:true};}
async function rendererFailure(response:Response,context:string):Promise<Error>{
  const raw=await response.text().catch(()=>"");
  let payload:Record<string,unknown>={};
  try{const parsed=JSON.parse(raw.slice(0,8192));if(parsed&&typeof parsed==="object")payload=parsed as Record<string,unknown>;}catch{}
  const rawMessage=typeof payload.error==="string"?payload.error:typeof payload.message==="string"?payload.message:raw;
  const safeMessage=rawMessage
    .replace(/https?:\/\/[^\s"'<>]+/gi,"[redacted-url]")
    .replace(/Bearer\s+[^\s"'<>]+/gi,"Bearer [redacted]")
    .replace(/(?:token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi,"[redacted]")
    .slice(0,500)
    .trim();
  const headerRequestId=response.headers.get("x-request-id");
  const bodyRequestId=typeof payload.requestId==="string"&&/^[a-zA-Z0-9-]{1,80}$/.test(payload.requestId)?payload.requestId:null;
  const requestId=bodyRequestId??(headerRequestId&&/^[a-zA-Z0-9-]{1,80}$/.test(headerRequestId)?headerRequestId:null);
  return new Error(`${context} HTTP ${response.status}${safeMessage?`: ${safeMessage}`:""}${requestId?` (requestId: ${requestId})`:""}.`);
}
function rendererApiKey(env:RendererEnv):string{
  const key=env.RENDERER_API_KEY??env.TTS_API_KEY;
  if(!key)throw new Error("External renderer is not configured. Set RENDERER_API_KEY or the shared TTS_API_KEY secret.");
  return key;
}
function rendererBase(env:RendererEnv):URL{
  let configuredUrl=env.RENDERER_API_URL;
  if(!configuredUrl&&env.TTS_API_URL){
    const ttsUrl=new URL(env.TTS_API_URL);
    if(ttsUrl.protocol!=="https:"||ttsUrl.username||ttsUrl.password||ttsUrl.search||ttsUrl.hash)throw new Error("TTS_API_URL must be a clean HTTPS endpoint before it can be reused for rendering.");
    configuredUrl=ttsUrl.origin;
  }
  if(!configuredUrl)throw new Error("External renderer is not configured. Set RENDERER_API_URL or the shared TTS_API_URL variable.");
  const u=new URL(configuredUrl);
  if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)throw new Error("RENDERER_API_URL must be a clean HTTPS base URL.");
  rendererApiKey(env);
  return u;
}
function mediaBase(env:RendererEnv):URL{
  if(!env.MEDIA_BASE_URL)throw new Error("MEDIA_BASE_URL is not configured.");
  const u=new URL(env.MEDIA_BASE_URL);
  if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)throw new Error("MEDIA_BASE_URL must be a clean HTTPS URL.");
  return u;
}
export async function handleVideoPreviewRequest(request:Request,env:RendererEnv):Promise<Response>{
  const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
  if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:{...headers,Allow:"GET"}});
  const m=new URL(request.url).pathname.match(/^\/media\/preview\/([a-f0-9]{64})$/);
  if(!m)return new Response("Not found",{status:404,headers});
  try{
    const raw=await env.OAUTH_KV.get(previewGrantKey(m[1]));
    if(!raw)return new Response("Preview link is invalid or expired.",{status:404,headers});
    const grant=JSON.parse(raw) as {userId:string;jobId:string;expiresAt:number};
    if(!grant.userId||!grant.jobId||grant.expiresAt<=Date.now())return new Response("Preview link is invalid or expired.",{status:404,headers});
    const base=rendererBase(env);
    const upstream=await fetch(new URL(`/preview/${grant.jobId}`,base),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(120_000)});
    if(!upstream.ok)return new Response("Preview is not available from the renderer.",{status:upstream.status===404?404:502,headers});
    const contentType=upstream.headers.get("content-type");
    if(contentType!=="video/mp4")return new Response("Renderer returned an unexpected preview type.",{status:502,headers});
    return new Response(upstream.body,{status:200,headers:{...headers,"Content-Type":"video/mp4","Content-Disposition":`inline; filename="${grant.jobId}-preview.mp4"`,...(upstream.headers.get("content-length")?{"Content-Length":upstream.headers.get("content-length")!}:{})}});
  }catch(e){console.error("Preview proxy failed:",e instanceof Error?e.message:"unknown error");return new Response("Unable to retrieve preview.",{status:502,headers});}
}
export async function handleShortsPreviewRequest(request:Request,env:RendererEnv):Promise<Response>{
  const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
  if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:{...headers,Allow:"GET"}});
  const match=new URL(request.url).pathname.match(/^\/media\/shorts-preview\/([a-f0-9]{64})$/);
  if(!match)return new Response("Not found",{status:404,headers});
  try{
    const raw=await env.OAUTH_KV.get(shortsPreviewGrantKey(match[1]));
    if(!raw)return new Response("Preview link is invalid or expired.",{status:404,headers});
    const grant=JSON.parse(raw) as {userId:string;previewId:string;expiresAt:number};
    if(!grant.userId||!grant.previewId||grant.expiresAt<=Date.now())return new Response("Preview link is invalid or expired.",{status:404,headers});
    const base=rendererBase(env);
    const upstream=await fetch(new URL(`/shorts-preview/${grant.previewId}`,base),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(120000)});
    if(!upstream.ok||upstream.headers.get("content-type")!=="video/mp4")return new Response("Shorts preview is unavailable.",{status:502,headers});
    return new Response(upstream.body,{status:200,headers:{...headers,"Content-Type":"video/mp4","Content-Disposition":`inline; filename="shorts-${grant.previewId}.mp4"`,...(upstream.headers.get("content-length")?{"Content-Length":upstream.headers.get("content-length")!}:{})}});
  }catch(error){console.error("Shorts preview proxy failed:",error instanceof Error?error.message:"unknown error");return new Response("Unable to retrieve Shorts preview.",{status:502,headers});}
}
export function registerVideoRendererTools(server:McpServer,authProps:Props|undefined,env:RendererEnv){

  server.registerTool("check_renderer_health",{
    description:"Check the FFmpeg renderer service health and execution mode. Does not start a render or call paid providers.",
    inputSchema:{},
  },async()=>{
    try{
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL("/health",endpoint),{signal:AbortSignal.timeout(15000)});
      if(!upstream.ok)throw new Error("Renderer health returned HTTP "+upstream.status+".");
      const health=await upstream.json() as {status?:string;executionMode?:string};
      return response({service:"renderer",...health,ready:health.status==="ok"});
    }catch(e){return failure(e);}
  });
  server.registerTool("check_indic_tts_health",{
    description:"Check the private self-hosted Indic Parler TTS model readiness through the renderer's authenticated service proxy. No synthesis is performed.",
    inputSchema:{},
  },async()=>{
    try{
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL("/v1/tts/health",endpoint),{headers:{Authorization:"Bearer "+rendererApiKey(env)},signal:AbortSignal.timeout(20000)});
      const health=await upstream.json().catch(()=>({status:"invalid_health_response",model_ready:false})) as {status?:string;model_ready?:boolean;model?:string;device?:string};
      return response({service:"indic-parler-tts",...health,ready:upstream.ok&&health.model_ready===true});
    }catch(e){return failure(e);}
  });

  server.registerTool("save_animation_character",{
    description:"Save a reusable owner-private character specification in the persistent renderer library. Stores metadata and provenance; no public sharing.",
    inputSchema:{character:z.record(z.string(),z.unknown()),sourceUrls:z.array(z.string().url().max(2048)).max(30).optional(),license:z.string().max(300).optional()},
  },async({character,sourceUrls,license})=>{
    try{const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/characters",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({owner:userId,character,metadata:{sourceUrls:sourceUrls??[],license:license??"unknown"}}),signal:AbortSignal.timeout(30000)});if(!upstream.ok)throw await rendererFailure(upstream,"Character library returned");return response(await upstream.json());}catch(e){return failure(e);}
  });
  server.registerTool("list_animation_characters",{description:"List reusable characters saved privately for the authenticated user.",inputSchema:{}},async()=>{
    try{const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/characters?owner="+encodeURIComponent(userId),endpoint),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(30000)});if(!upstream.ok)throw await rendererFailure(upstream,"Character library returned");return response(await upstream.json());}catch(e){return failure(e);}
  });
  server.registerTool("get_animation_character",{description:"Retrieve one saved character specification from the authenticated user's private library.",inputSchema:{characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i)}},async({characterId})=>{
    try{const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/characters/"+encodeURIComponent(characterId)+"?owner="+encodeURIComponent(userId),endpoint),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(30000)});if(!upstream.ok)throw await rendererFailure(upstream,"Character library returned");return response(await upstream.json());}catch(e){return failure(e);}
  });
  server.registerTool("list_animation_character_versions",{
    description:"List immutable saved versions of a reusable character in the authenticated user's private library.",
    inputSchema:{characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i)},
  },async({characterId})=>{
    try{const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/characters/"+encodeURIComponent(characterId)+"/versions?owner="+encodeURIComponent(userId),endpoint),{headers:{Authorization:"Bearer "+rendererApiKey(env)},signal:AbortSignal.timeout(30000)});if(!upstream.ok)throw await rendererFailure(upstream,"Character version history returned");return response(await upstream.json());}catch(e){return failure(e);}
  });
  server.registerTool("get_animation_character_version",{
    description:"Retrieve a specific immutable version of a saved character from the authenticated user's private library.",
    inputSchema:{characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),version:z.number().int().positive()},
  },async({characterId,version})=>{
    try{const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/characters/"+encodeURIComponent(characterId)+"/versions/"+version+"?owner="+encodeURIComponent(userId),endpoint),{headers:{Authorization:"Bearer "+rendererApiKey(env)},signal:AbortSignal.timeout(30000)});if(!upstream.ok)throw await rendererFailure(upstream,"Character version returned");return response(await upstream.json());}catch(e){return failure(e);}
  });
  server.registerTool("delete_animation_character",{description:"Delete one saved character from the authenticated user's private library.",inputSchema:{characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i)}},async({characterId})=>{
    try{const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/characters/"+encodeURIComponent(characterId)+"?owner="+encodeURIComponent(userId),endpoint),{method:"DELETE",headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(30000)});if(!upstream.ok)throw await rendererFailure(upstream,"Character library returned");return response(await upstream.json());}catch(e){return failure(e);}
  });

  server.registerTool("submit_video_scene_voice",{
    description:"Submit Marathi/Hindi/English speech to the self-hosted Indic Parler batch queue and return immediately. This avoids long Cloudflare requests and 524 timeouts. Call get_video_scene_voice_status until completed; it then saves the private audio artifact. No paid TTS fallback.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),language:z.enum(["Marathi","Hindi","English"]).optional(),style:z.enum(["default","warm","formal"]).default("default"),characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i).optional(),startSeconds:z.number().min(0).max(30).optional(),voiceDescription:z.string().trim().max(300).optional(),text:z.string().trim().min(1).max(5000).optional()},
  },async({jobId,sceneNumber,language,style,characterId,startSeconds:requestedStartSeconds,voiceDescription,text})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId||job.stage!=="review")throw new Error("Voice submission requires this account's private preview at review stage.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const subtitlesFollowNarration=manifest.subtitles.content===buildNarrationSrt(manifest.voiceoverTracks);const track=manifest.voiceoverTracks.find(item=>item.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found.");
      let speechText=text,startSeconds=requestedStartSeconds??0;
      if(characterId){
        const cast=getTrackCast(track);
        const actor=cast.find(item=>item.id===characterId||item.character&&typeof item.character==="object"&&(item.character as Record<string,unknown>).id===characterId);
        if(!actor)throw new Error("The selected character is not in this scene cast.");
        if(!speechText&&typeof actor.dialogue==="string")speechText=actor.dialogue;
        if(requestedStartSeconds===undefined&&Number.isFinite(actor.dialogueStartSeconds))startSeconds=Number(actor.dialogueStartSeconds);
        if(!speechText?.trim())throw new Error("The selected character has no dialogue; supply text or add dialogue to the cast.");
      }else if(!speechText){speechText=typeof track.narrationText==="string"?track.narrationText:undefined;}
      if(typeof speechText!=="string"||!speechText.trim())throw new Error("No dialogue text is available for this scene.");
      const pendingKey=pendingVoiceKey(userId,jobId,sceneNumber,characterId??"");
      if(await env.OAUTH_KV.get(pendingKey))throw new Error("A voice batch is already pending for this scene and speaker. Check get_video_scene_voice_status before submitting another.");
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL("/v1/audio/local-speech/submit",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({text:speechText,language:language??manifest.language,style,description:voiceDescription}),signal:AbortSignal.timeout(30000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Self-hosted Indic TTS submit returned");
      const queued=await upstream.json() as {batchId?:string;provider?:string;status?:string};
      if(typeof queued.batchId!=="string"||!/^batch_[A-Za-z0-9_-]{1,120}$/.test(queued.batchId))throw new Error("Self-hosted Indic TTS returned an invalid batch ID.");
      await env.OAUTH_KV.put(pendingKey,JSON.stringify({batchId:queued.batchId,text:speechText,characterId:characterId??null,startSeconds,language:language??manifest.language,style,voiceDescription,provider:queued.provider??"indic-parler-self-hosted"}),{expirationTtl:30*24*60*60});
      return response({jobId,sceneNumber,characterId:characterId??null,batchId:queued.batchId,status:"queued",provider:queued.provider??"indic-parler-self-hosted",nextAction:"Call get_video_scene_voice_status with this jobId, sceneNumber and optional characterId until status is completed. Audio will then be saved privately."});
    }catch(e){return failure(e);}
  });

  server.registerTool("get_video_scene_voice_status",{
    description:"Check a previously submitted self-hosted Indic Parler voice batch. When completed, securely saves the audio to the private scene manifest and returns the next lip-sync/mix step. This is the polling half of submit_video_scene_voice.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i).optional()},
  },async({jobId,sceneNumber,characterId})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId||job.stage!=="review")throw new Error("Voice status requires this account's private preview at review stage.");
      const pendingKey=pendingVoiceKey(userId,jobId,sceneNumber,characterId??"");
      const pendingRaw=await env.OAUTH_KV.get(pendingKey);if(!pendingRaw)throw new Error("No pending voice batch exists for this scene and speaker.");
      const pending=JSON.parse(pendingRaw) as {batchId:string;text:string;characterId:string|null;startSeconds:number;language:string;style:string;voiceDescription?:string;provider:string};
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL("/v1/audio/local-speech/status",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({batchId:pending.batchId}),signal:AbortSignal.timeout(30000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Self-hosted Indic TTS status returned");
      const result=await upstream.json() as {status:string;audioBase64?:string;mimeType?:string;provider?:string;latencyMs?:number};
      if(result.status!=="completed")return response({jobId,sceneNumber,characterId:characterId??null,batchId:pending.batchId,status:result.status,nextAction:"Wait briefly, then call get_video_scene_voice_status again. Do not submit a duplicate batch."});
      if(typeof result.audioBase64!=="string")throw new Error("Completed TTS batch did not include audio.");
      const audioBytes=Uint8Array.from(atob(result.audioBase64),c=>c.charCodeAt(0));
      const maxBytes=pending.characterId?4*1024*1024:15*1024*1024;
      if(!audioBytes.length||audioBytes.length>maxBytes)throw new Error("Generated audio is empty or exceeds the private artifact size limit.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const subtitlesFollowNarration=manifest.subtitles.content===buildNarrationSrt(manifest.voiceoverTracks);const track=manifest.voiceoverTracks.find(item=>item.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found.");
      const mimeType=result.mimeType??"audio/wav";
      if(pending.characterId){
        const cast=getTrackCast(track);
        for(const castActor of cast){castActor.mouthCues=[];if(castActor.isLeadRig||castActor.id==="lead"||castActor.id===(track.characterSpec as Record<string,unknown>|undefined)?.id)delete track.mouthCues;if(castActor.action==="talk")castActor.action="idle";}
        const actor=cast.find(item=>item.id===pending.characterId||item.character&&typeof item.character==="object"&&(item.character as Record<string,unknown>).id===pending.characterId);
        if(!actor)throw new Error("The speaker is no longer in this scene cast; the generated audio was not attached.");
        await env.OAUTH_KV.put(speakerAudioKey(userId,jobId,sceneNumber,pending.characterId),result.audioBase64,{expirationTtl:30*24*60*60});
        const dialogueTracks=Array.isArray(track.dialogueAudioTracks)?track.dialogueAudioTracks as Array<Record<string,unknown>>:[];
        const next={characterId:pending.characterId,audioMimeType:mimeType,startSeconds:pending.startSeconds,text:pending.text,voiceDescription:pending.voiceDescription,provider:result.provider??pending.provider};
        const prior=dialogueTracks.findIndex(item=>item.characterId===pending.characterId);if(prior>=0)dialogueTracks[prior]=next;else dialogueTracks.push(next);
        track.dialogueAudioTracks=dialogueTracks;track.audioArtifactRef="pending-dialogue-mix";delete track.audioMimeType;
      }else{
        await env.OAUTH_KV.put(audioKey(userId,jobId,sceneNumber),result.audioBase64,{expirationTtl:30*24*60*60});
        track.audioArtifactRef="local-tts";track.audioMimeType=mimeType;track.narrationText=pending.text;
      }
      await env.OAUTH_KV.delete(soundscapeSourceKey(userId,jobId,sceneNumber));
      if(subtitlesFollowNarration)manifest.subtitles.content=buildNarrationSrt(manifest.voiceoverTracks);
      if(manifest.programmaticAudioMode!=="silent")manifest.programmaticAudioMode="narration_with_music";
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(manifest),{expirationTtl:30*24*60*60});
      await env.OAUTH_KV.delete(pendingKey);
      const nextAction=pending.characterId?"Call mix_video_scene_dialogue after all speaker tracks are ready, then align_video_scene_lipsync for each speaker and revise_video_scene.":"Call revise_video_scene to queue the private narration-backed render.";
      return response({jobId,sceneNumber,characterId:pending.characterId,provider:result.provider??pending.provider,audioMimeType:mimeType,audioBytes:audioBytes.length,latencyMs:result.latencyMs,status:"completed",nextAction,paidFallback:false});
    }catch(e){return failure(e);}
  });

  server.registerTool("synthesize_video_scene_voice",{
    description:"Generate scene narration or timed character dialogue. Select Edge TTS or Indic Parler explicitly for comparison, or use auto to preserve the configured self-hosted provider. Saves audio privately and returns synthesis latency and voice metadata. No paid TTS fallback.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),language:z.enum(["Marathi","Hindi","English"]).optional(),style:z.enum(["default","warm","formal"]).default("default"),characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i).optional(),startSeconds:z.number().min(0).max(30).optional().describe("Optional dialogue offset in seconds; defaults to the selected cast member's dialogueStartSeconds when present."),voiceDescription:z.string().trim().max(300).optional(),mithiVoice:z.enum(["satvik","anirban","nakul","vasant","siddhant","charvi","ahana","vaidehi","malini","jahnavi"]).optional().describe("Optional Mithi v2 Flash voice; only used when the Mithi self-hosted provider is configured."),ttsProvider:z.enum(["auto","edge-tts","indic-parler"]).default("auto").describe("Choose Edge TTS or Indic Parler explicitly for comparison; auto preserves the configured provider."),edgeTtsVoice:z.enum(["mr-IN-AarohiNeural","mr-IN-ManoharNeural","hi-IN-SwaraNeural","hi-IN-MadhurNeural","en-IN-NeerjaNeural","en-IN-PrabhatNeural"]).optional().describe("Optional Edge TTS voice; must match the selected language."),text:z.string().trim().min(1).max(5000).optional()},
  },async({jobId,sceneNumber,language,style,characterId,startSeconds:requestedStartSeconds,voiceDescription,mithiVoice,ttsProvider,edgeTtsVoice,text})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");if(job.stage!=="review")throw new Error("Wait until the private preview is ready before changing scene audio.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const subtitlesFollowNarration=manifest.subtitles.content===buildNarrationSrt(manifest.voiceoverTracks);const track=manifest.voiceoverTracks.find(t=>t.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found in video manifest.");
      let speechText=text;
      let startSeconds=requestedStartSeconds ?? 0;
      if(!speechText&&characterId){
        const cast=getTrackCast(track);if(!cast.length)throw new Error("Speaker-specific TTS requires a multi-character or Blender cast.");
        const actor=cast.find(item=>item.id===characterId||item.character&&typeof item.character==="object"&&(item.character as Record<string,unknown>).id===characterId);
        if(!actor)throw new Error("The selected character is not in this scene cast.");
        if(typeof actor.dialogue==="string")speechText=actor.dialogue;
        if(requestedStartSeconds===undefined&&Number.isFinite(actor.dialogueStartSeconds))startSeconds=Number(actor.dialogueStartSeconds);
        if(!speechText?.trim())throw new Error("The selected character has no dialogue in this scene. Supply explicit text or choose a speaking character.");
      }else if(!speechText){
        speechText=typeof track.narrationText==="string"?track.narrationText:undefined;
      }
      if(typeof speechText!=="string"||!speechText.trim())throw new Error("No dialogue text is available for this scene or character.");
      const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/audio/local-speech",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({text:speechText,language:language??manifest.language,style,voiceDescription,mithiVoice,provider:ttsProvider,edgeTtsVoice}),signal:AbortSignal.timeout(ttsProvider==="edge-tts"?240000:30*60*1000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Local TTS provider returned");
      const bytes=new Uint8Array(await upstream.arrayBuffer());if(!bytes.length||bytes.length>(characterId?4:15)*1024*1024)throw new Error("Local TTS audio is empty or exceeds the private artifact limit.");
      let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
      const encodedAudio=btoa(binary),audioMimeType=upstream.headers.get("x-audio-mime-type")||upstream.headers.get("content-type")||"audio/mpeg";
      const latencyHeader=upstream.headers.get("x-tts-latency-ms"),latencyMs=latencyHeader&&/^\\d{1,9}$/.test(latencyHeader)?Number(latencyHeader):undefined,actualVoice=upstream.headers.get("x-tts-voice")||undefined;
      if(characterId){
        const cast=getTrackCast(track);if(!cast.length)throw new Error("Speaker-specific TTS requires a multi-character or Blender cast.");for(const castActor of cast){castActor.mouthCues=[];if(castActor.isLeadRig||castActor.id==="lead"||castActor.id===(track.characterSpec as Record<string,unknown>|undefined)?.id)delete track.mouthCues;if(castActor.action==="talk")castActor.action="idle";}const actor=cast.find(item=>item.id===characterId||item.character&&typeof item.character==="object"&&(item.character as Record<string,unknown>).id===characterId);if(!actor)throw new Error("The selected character is not in this scene cast.");
        await env.OAUTH_KV.put(speakerAudioKey(userId,jobId,sceneNumber,characterId),encodedAudio,{expirationTtl:30*24*60*60});
        if(cast.length===1&&startSeconds===0){await env.OAUTH_KV.put(audioKey(userId,jobId,sceneNumber),encodedAudio,{expirationTtl:30*24*60*60});track.audioArtifactRef="local-tts-speaker";track.audioMimeType=audioMimeType;track.narrationText=speechText;}else{track.audioArtifactRef="pending-dialogue-mix";delete track.audioMimeType;}
        const dialogueTracks=Array.isArray(track.dialogueAudioTracks)?track.dialogueAudioTracks as Array<Record<string,unknown>>:[];
        const next={characterId,audioMimeType,startSeconds,text:speechText,voiceDescription,mithiVoice,edgeTtsVoice:ttsProvider==="edge-tts"?actualVoice:undefined,provider:upstream.headers.get("x-audio-provider")||"local-tts",voice:actualVoice,latencyMs};
        const prior=dialogueTracks.findIndex(item=>item.characterId===characterId);if(prior>=0)dialogueTracks[prior]=next;else dialogueTracks.push(next);
        track.dialogueAudioTracks=dialogueTracks;
      }else{
        if(Array.isArray(track.dialogueAudioTracks)&&track.dialogueAudioTracks.length)throw new Error("This scene already has character-specific dialogue tracks. Remove those speaker tracks before replacing them with narration-only audio.");
        await env.OAUTH_KV.put(audioKey(userId,jobId,sceneNumber),encodedAudio,{expirationTtl:30*24*60*60});
        track.audioArtifactRef="local-tts";track.audioMimeType=audioMimeType;track.narrationText=speechText;track.ttsProvider=upstream.headers.get("x-audio-provider")||"local-tts";track.ttsVoice=actualVoice;track.ttsLatencyMs=latencyMs;
        const cast=getTrackCast(track);for(const actor of cast){actor.mouthCues=[];if(actor.isLeadRig||actor.id==="lead"||actor.id===(track.characterSpec as Record<string,unknown>|undefined)?.id)track.mouthCues=[];if(actor.action==="talk")actor.action="idle";}
      }
      await env.OAUTH_KV.delete(soundscapeSourceKey(userId,jobId,sceneNumber));
      if(subtitlesFollowNarration)manifest.subtitles.content=buildNarrationSrt(manifest.voiceoverTracks);
      if(manifest.programmaticAudioMode!=="silent")manifest.programmaticAudioMode="narration_with_music";
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(manifest),{expirationTtl:30*24*60*60});
      const sceneCast=getTrackCast(track);
      const singleCharacterId=sceneCast.length===1?String(sceneCast[0].id??""):"";
      const nextAction=characterId
        ? (singleCharacterId&&startSeconds===0 ? "Call align_video_scene_lipsync with characterId "+singleCharacterId+", then call revise_video_scene to queue the private audio-backed render." : "Call mix_video_scene_dialogue after generating all speaker tracks, then align lip sync for each speaker.")
        : "Call revise_video_scene to queue the private narration-backed render.";
      return response({jobId,sceneNumber,characterId:characterId??null,provider:upstream.headers.get("x-audio-provider")||"local-tts",voice:actualVoice,latencyMs,audioMimeType,audioBytes:bytes.length,status:"saved",nextAction,paidFallback:false});
    }catch(e){return failure(e);}
  });

  server.registerTool("remove_video_scene_speaker_voice",{
    description:"Remove one character's saved dialogue audio and lip-sync cues from a private scene before revising its cast or dialogue.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i)},
  },async({jobId,sceneNumber,characterId})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");if(job.stage!=="review")throw new Error("Wait until the private preview is ready before changing scene audio.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const subtitlesFollowNarration=manifest.subtitles.content===buildNarrationSrt(manifest.voiceoverTracks);const track=manifest.voiceoverTracks.find(item=>item.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found.");
      const cast=getTrackCast(track);
      const actor=cast.find(item=>item.id===characterId||item.character&&typeof item.character==="object"&&(item.character as Record<string,unknown>).id===characterId);if(!actor)throw new Error("The selected character is not in this scene cast.");
      const dialogueTracks=Array.isArray(track.dialogueAudioTracks)?track.dialogueAudioTracks as Array<Record<string,unknown>>:[];
      if(!dialogueTracks.some(item=>item.characterId===characterId))throw new Error("No saved speaker audio exists for this character.");
      await env.OAUTH_KV.delete(speakerAudioKey(userId,jobId,sceneNumber,characterId));
      const remainingDialogueTracks=dialogueTracks.filter(item=>item.characterId!==characterId);
      track.dialogueAudioTracks=remainingDialogueTracks;
      await env.OAUTH_KV.delete(soundscapeSourceKey(userId,jobId,sceneNumber));
      track.narrationText=remainingDialogueTracks.map(item=>String(item.text||"")).join(" ");
      actor.dialogue="";actor.mouthCues=[];if(actor.isLeadRig||actor.id==="lead"||actor.id===(track.characterSpec as Record<string,unknown>|undefined)?.id)delete track.mouthCues;if(actor.action==="talk")actor.action="idle";
      if(remainingDialogueTracks.length){track.audioArtifactRef="pending-dialogue-mix";delete track.audioMimeType;}
      else{
        await env.OAUTH_KV.delete(audioKey(userId,jobId,sceneNumber));
        delete track.audioArtifactRef;delete track.audioMimeType;
      }
      if(subtitlesFollowNarration)manifest.subtitles.content=buildNarrationSrt(manifest.voiceoverTracks);
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(manifest),{expirationTtl:30*24*60*60});
      return response({jobId,sceneNumber,characterId,remainingSpeakers:remainingDialogueTracks.length,status:"removed",nextAction:remainingDialogueTracks.length?"Call mix_video_scene_dialogue for the remaining speakers, then align their lip sync and revise the scene.":"Call revise_video_scene to render the scene without the removed speaker audio."});
    }catch(e){return failure(e);}
  });
  server.registerTool("mix_video_scene_dialogue",{
    description:"Mix the saved per-character local TTS tracks for a multi-character scene into one synchronized private scene audio artifact. Call after synthesize_video_scene_voice with characterId for each speaker.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive()},
  },async({jobId,sceneNumber})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");if(job.stage!=="review")throw new Error("Wait until the private preview is ready before changing scene audio.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const subtitlesFollowNarration=manifest.subtitles.content===buildNarrationSrt(manifest.voiceoverTracks);const track=manifest.voiceoverTracks.find(t=>t.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found.");
      const dialogueTracks=Array.isArray(track.dialogueAudioTracks)?track.dialogueAudioTracks as Array<Record<string,unknown>>:[];
      if(!dialogueTracks.length||dialogueTracks.length>4)throw new Error("Generate 1 to 4 character-specific voice tracks before mixing.");
      const cast=getTrackCast(track);
      if(!cast.length)throw new Error("Dialogue mixing requires a saved multi-character scene cast.");
      const castIds=new Set(cast.flatMap(actor=>[String(actor.id??""),actor.character&&typeof actor.character==="object"?String((actor.character as Record<string,unknown>).id??""):""]).filter(Boolean));
      const speakerIds=new Set(dialogueTracks.map(item=>String(item.characterId??"")));
      if([...speakerIds].some(id=>!castIds.has(id)))throw new Error("A saved speaker audio track does not belong to this scene cast.");
      const inputs=[];for(const item of dialogueTracks){const characterId=String(item.characterId||"");const encoded=await env.OAUTH_KV.get(speakerAudioKey(userId,jobId,sceneNumber,characterId));if(!encoded)throw new Error("Speaker audio is missing for "+characterId+".");inputs.push({characterId,audioBase64:encoded,mimeType:String(item.audioMimeType||"audio/mpeg"),startSeconds:Number(item.startSeconds)||0});}
      const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/audio/mix",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({tracks:inputs}),signal:AbortSignal.timeout(240000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Local dialogue mixer returned");
      const bytes=new Uint8Array(await upstream.arrayBuffer());if(!bytes.length||bytes.length>15*1024*1024)throw new Error("Mixed dialogue audio is empty or exceeds the private artifact limit.");
      let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
      await env.OAUTH_KV.put(audioKey(userId,jobId,sceneNumber),btoa(binary),{expirationTtl:30*24*60*60});
      await env.OAUTH_KV.delete(soundscapeSourceKey(userId,jobId,sceneNumber));
      track.audioArtifactRef="local-tts-mix";track.audioMimeType=upstream.headers.get("x-audio-mime-type")||"audio/mpeg";track.narrationText=[...dialogueTracks].sort((a,b)=>(Number(a.startSeconds)||0)-(Number(b.startSeconds)||0)).map(item=>String(item.text||"")).join(" ");
      if(subtitlesFollowNarration)manifest.subtitles.content=buildNarrationSrt(manifest.voiceoverTracks);
      if(manifest.programmaticAudioMode!=="silent")manifest.programmaticAudioMode="narration_with_music";await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(manifest),{expirationTtl:30*24*60*60});
      return response({jobId,sceneNumber,speakerCount:inputs.length,audioBytes:bytes.length,provider:"ffmpeg-local-mix",status:"saved",nextAction:"Call align_video_scene_lipsync once per character, then revise_video_scene to queue the updated private render."});
    }catch(e){return failure(e);}
  });
  server.registerTool("mix_video_scene_soundscape",{
    description:"Mix an existing private scene dialogue track with user-supplied licensed music, ambience and SFX using the local FFmpeg soundscape mixer. Dialogue ducking is supported. No paid media provider is used.",
    inputSchema:{
      jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),
      tracks:z.array(z.object({role:z.enum(["music","ambience","sfx"]),audioBase64:z.string().min(4).max(11200000),mimeType:z.enum(["audio/wav","audio/mpeg"]),startSeconds:z.number().min(0).max(3600).default(0),gainDb:z.number().min(-36).max(12).default(0),fadeInSeconds:z.number().min(0).max(30).optional(),fadeOutSeconds:z.number().min(0).max(30).optional(),durationSeconds:z.number().min(0.1).max(3600).optional().describe("Required when fadeOutSeconds is set.")})).max(11).default([]),
      ducking:z.boolean().default(true),duckingSettings:z.object({ratio:z.number().min(1).max(20).optional(),attackMs:z.number().min(1).max(1000).optional(),releaseMs:z.number().min(20).max(3000).optional(),thresholdDb:z.number().min(-60).max(-6).optional()}).optional().describe("Optional dialogue-sidechain response: compression ratio, attack, release and threshold in dB.")
    },
  },async({jobId,sceneNumber,tracks,ducking,duckingSettings})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId||job.stage!=="review")throw new Error("Soundscape editing requires this account's private preview at review stage.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const track=manifest.voiceoverTracks.find(item=>item.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found.");
      const sourceKey=soundscapeSourceKey(userId,jobId,sceneNumber);
      let dialogueBase=await env.OAUTH_KV.get(sourceKey);
      if(!dialogueBase){
        dialogueBase=await env.OAUTH_KV.get(audioKey(userId,jobId,sceneNumber));
        if(!dialogueBase)throw new Error("Scene dialogue audio is missing. Generate or attach speech before adding a soundscape.");
        await env.OAUTH_KV.put(sourceKey,dialogueBase,{expirationTtl:30*24*60*60});
      }
      const dialogueMime=String(track.soundscapeBaseMimeType??track.audioMimeType??"audio/mpeg");
      const totalEncoded=tracks.reduce((sum,item)=>sum+item.audioBase64.length,dialogueBase.length);
      if(totalEncoded>20*1024*1024)throw new Error("Combined soundscape upload exceeds the 20 MiB encoded limit.");
      const inputs=[{role:"dialogue",audioBase64:dialogueBase,mimeType:dialogueMime,startSeconds:0,gainDb:0},...tracks];
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL("/v1/audio/mix",endpoint),{method:"POST",headers:{Authorization:"Bearer "+rendererApiKey(env),"Content-Type":"application/json"},body:JSON.stringify({soundscapeTracks:inputs,ducking,duckingSettings}),signal:AbortSignal.timeout(240000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Local soundscape mixer returned");
      const bytes=new Uint8Array(await upstream.arrayBuffer());if(!bytes.length||bytes.length>15*1024*1024)throw new Error("Mixed soundscape is empty or exceeds the private artifact limit.");
      let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
      await env.OAUTH_KV.put(audioKey(userId,jobId,sceneNumber),btoa(binary),{expirationTtl:30*24*60*60});
      track.audioArtifactRef="soundscape-mix";track.audioMimeType=upstream.headers.get("x-audio-mime-type")||"audio/mpeg";
      track.soundscapeRoles=tracks.map(item=>item.role);track.soundscapeDucking=ducking;track.soundscapeBaseMimeType=dialogueMime;
      manifest.programmaticAudioMode="silent";
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(manifest),{expirationTtl:30*24*60*60});
      return response({jobId,sceneNumber,trackCount:inputs.length-1,roles:track.soundscapeRoles,ducking,provider:"ffmpeg-soundscape-mix",audioBytes:bytes.length,status:"saved",nextAction:"Call revise_video_scene with an empty patch to queue the updated private preview."});
    }catch(e){return failure(e);}
  });
  server.registerTool("align_video_scene_lipsync",{
    description:"Create local Rhubarb mouth-cue timings for the selected character's saved voice audio and attach the cues to its scene manifest. Rhubarb Lip Sync is bundled in the renderer image.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),characterId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),language:z.enum(["Marathi","Hindi","English"]).default("Marathi"),dialogue:z.string().max(5000).optional()},
  },async({jobId,sceneNumber,characterId,language,dialogue})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");if(job.stage!=="review")throw new Error("Wait until the private preview is ready before changing scene audio.");
      const encoded=await env.OAUTH_KV.get(speakerAudioKey(userId,jobId,sceneNumber,characterId));if(!encoded)throw new Error("Speaker-specific audio is not available for this character; synthesize this character\u2019s voice first. Mixed scene audio is never assigned to an individual character.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const track=manifest.voiceoverTracks.find(t=>t.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found in video manifest.");
      const speakerMeta=Array.isArray(track.dialogueAudioTracks)?(track.dialogueAudioTracks as Array<Record<string,unknown>>).find(item=>item.characterId===characterId):undefined;
      const endpoint=rendererBase(env);const upstream=await fetch(new URL("/v1/audio/lip-sync",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({audioBase64:encoded,dialogue:dialogue??String(speakerMeta?.text??track.narrationText??""),language,mimeType:speakerMeta?.audioMimeType||track.audioMimeType||"audio/mpeg"}),signal:AbortSignal.timeout(180000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Local lip-sync returned");
      const cues=await upstream.json() as {cues?:Array<{start:number;end:number;shape:string}>};
      const cast=getTrackCast(track);if(!cast.length)throw new Error("Scene does not contain a multi-character or Blender cast to receive lip-sync cues.");
      const actor=cast.find(item=>item.id===characterId||item.character&&typeof item.character==="object"&&(item.character as Record<string,unknown>).id===characterId);if(!actor)throw new Error("The requested character is not in this scene cast.");
      const dialogueTracks=Array.isArray(track.dialogueAudioTracks)?track.dialogueAudioTracks as Array<Record<string,unknown>>:[];const offset=Number(dialogueTracks.find(item=>item.characterId===characterId)?.startSeconds)||0;const alignedCues=(cues.cues??[]).map(cue=>({...cue,start:cue.start+offset,end:cue.end+offset}));actor.mouthCues=alignedCues;if(actor.isLeadRig||actor.id==="lead"||actor.id===(track.characterSpec as Record<string,unknown>|undefined)?.id)track.mouthCues=alignedCues;const blenderActors=Array.isArray(track.actors)?track.actors as Array<Record<string,unknown>>:[];const blenderActor=blenderActors.find(item=>item.id===characterId);if(blenderActor)blenderActor.mouthCues=alignedCues;
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(manifest),{expirationTtl:30*24*60*60});
      return response({jobId,sceneNumber,...cues,nextAction:"After all speaking characters have mouth cues, call revise_video_scene with an empty patch to render the audio-backed private revision."});
    }catch(e){return failure(e);}
  });
  server.registerTool("render_authorized_shorts_preview",{
    description:"Create a private 9:16 Shorts preview from an authorized source video URL. Requires explicit rights attestations and human review confirmation. The source host must be in the renderer ASSET_HOST_ALLOWLIST. Clips are limited to 180 seconds. No YouTube download, upload, or publishing is performed.",
    inputSchema:{
      sourceVideoUrl:z.string().url().max(2048),
      startSeconds:z.number().finite().min(0),
      endSeconds:z.number().finite().positive().max(86400),
      subtitlesSrt:z.string().max(200000).optional(),
      licenseMetadata:z.enum(["creativeCommon","youtube","unknown"]),
      creatorPermissionConfirmed:z.boolean(),
      thirdPartyAudioCleared:z.boolean(),
      thirdPartyVisualsCleared:z.boolean(),
      attributionPlan:z.string().max(2000).default(""),
      authorizedSourceFileProvided:z.boolean(),
      humanReviewConfirmed:z.boolean().describe("Confirm a human reviewed the source and supporting rights evidence."),
      licensedContent:z.boolean().nullable().optional().describe("YouTube contentDetails.licensedContent claim signal; null/omitted means not reported."),
      contentOwnerClaimDisposition:z.enum(["unknown","unresolved","resolved","no_claim_reported","not_reported"]).default("unknown").describe("Human-reviewed disposition of the content-owner claim signal; not a legal ownership verdict."),
      claimEvidenceReference:z.string().trim().min(1).max(2000).optional().describe("Reference/URL or internal evidence ID supporting a resolved claim disposition."),
    },
  },async(input)=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      if(input.endSeconds<=input.startSeconds||input.endSeconds-input.startSeconds>180)throw new Error("Clip duration must be positive and no longer than 180 seconds.");
      if(input.licensedContent===true&&input.contentOwnerClaimDisposition!=="resolved")throw new Error("Rights gate blocked preview: YouTube reports a content-owner claim; a human must verify resolution and provide evidence.");
      if(input.licensedContent===false&&!["no_claim_reported","resolved"].includes(input.contentOwnerClaimDisposition))throw new Error("Rights gate blocked preview: no claim flag is not proof of ownership; record a human-reviewed no_claim_reported or resolved disposition.");
      if((input.licensedContent===null||input.licensedContent===undefined)&&!["not_reported","resolved"].includes(input.contentOwnerClaimDisposition))throw new Error("Rights gate blocked preview: claim status was not reported; record not_reported after human review or a documented resolution.");
      if(input.contentOwnerClaimDisposition==="unknown"||input.contentOwnerClaimDisposition==="unresolved")throw new Error("Rights gate blocked preview: content-owner claim disposition is unknown or unresolved.");
      if(input.contentOwnerClaimDisposition==="resolved"&&!input.claimEvidenceReference?.trim())throw new Error("Rights gate blocked preview: claim resolution evidence reference is required.");
      if(input.licenseMetadata!=="creativeCommon"&&!input.creatorPermissionConfirmed)throw new Error("Documented creator/rightsholder permission is required for standard or unknown licence.");
      if(input.licenseMetadata==="creativeCommon"&&!input.attributionPlan.trim())throw new Error("An attribution plan is required for Creative Commons sources.");
      if(!input.thirdPartyAudioCleared||!input.thirdPartyVisualsCleared||!input.authorizedSourceFileProvided||!input.humanReviewConfirmed)throw new Error("Rights gate blocked preview: audio, visuals, authorized source file, and human review must all be confirmed.");
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL("/v1/shorts/preview",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({sourceVideoUrl:input.sourceVideoUrl,startSeconds:input.startSeconds,endSeconds:input.endSeconds,subtitlesSrt:input.subtitlesSrt??""}),signal:AbortSignal.timeout(180000)});
      if(!upstream.ok)throw await rendererFailure(upstream,"Shorts renderer returned");
      const rendered=await upstream.json() as {previewId:string;status:string;durationSeconds:number;byteLength:number;aspectRatio:string};
      if(!/^[0-9a-f-]{36}$/i.test(rendered.previewId)||rendered.status!=="preview_ready"||rendered.aspectRatio!=="9:16"||!Number.isFinite(rendered.durationSeconds)||rendered.durationSeconds<=0||rendered.durationSeconds>180||!Number.isInteger(rendered.byteLength)||rendered.byteLength<=0)throw new Error("Renderer returned invalid or incomplete Shorts preview metadata.");
      const token=randomToken(),expiresAt=Date.now()+10*60*1000;
      await env.OAUTH_KV.put(shortsPreviewGrantKey(token),JSON.stringify({userId,previewId:rendered.previewId,expiresAt}),{expirationTtl:600});
      const base=mediaBase(env);
      return response({...rendered,previewUrl:new URL(`/media/shorts-preview/${token}`,base).toString(),expiresAt:new Date(expiresAt).toISOString(),rightsReview:"User attestations, human claim disposition, and human review confirmation; not independently verified legal clearance.",claimSignal:{licensedContent:input.licensedContent??null,disposition:input.contentOwnerClaimDisposition,evidenceReference:input.claimEvidenceReference?.trim()||null},ownershipWarning:"A false or absent licensedContent flag does not prove uploader ownership or clear third-party rights.",note:"Private preview only. No YouTube upload or publishing occurred."});
    }catch(error){return failure(error);}
  });
  server.registerTool("render_video_preview",{
    description:"Render a private video preview using HyperFrames, FFmpeg, provider-free 2D characters, multi-character scenes, or the Blender CPU 3D character runtime. Blender mode supports articulated stylized 3D character actions and expressions with local audio; it never enables paid AI media fallbacks. Creates a preview only; it does not upload or publish to YouTube.",
    inputSchema:{jobId:z.string().uuid(),sceneNumber:z.number().int().positive().optional(),renderRuntime:z.enum(["ffmpeg","hyperframes"]).optional().describe("Choose the scene composition engine; HyperFrames uses the HTML timeline runtime, FFmpeg keeps the existing join path."),renderMode:z.enum(["generic_character","multi_character","blender_3d"]).optional().describe("Use provider-free 2D vector characters, 1 to 4 cast members, or a true Blender-rendered 3D scene. Blender mode supports one lead plus up to three independently positioned/action-timed rig clones."),characterSpec:z.record(z.string(),z.unknown()).optional(),sceneSpec:z.record(z.string(),z.unknown()).optional().describe("Multi-character schema: {title,characters:[{id,character:{name,archetype,palette,appearance,proportions,optional parts},action,expression,positionX,positionY,scale,dialogue,dialogueStartSeconds,gazeTarget,mouthCues:[{start,end,shape}]}],interactions:[{actorId,targetId,type,startSeconds,endSeconds}],cameraSpec,backgroundSpec}. Each character must contain its nested character specification; aliases characterSpec/spec are also accepted inside a cast member."),characterAction:z.enum(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]).optional(),characterExpression:z.enum(["happy","sad","surprised","angry","thinking","neutral"]).optional(),backgroundSpec:z.object({environment:z.enum(["meadow","forest","city","space","beach","room","mountain"]).optional(),skyColor:z.string().optional(),groundColor:z.string().optional(),accentColor:z.string().optional()}).optional(),programmaticAudioMode:z.enum(["narration_with_music","music_only","silent"]).optional().describe("Provider-free modes only. narration_with_music mixes an existing scene voiceover with quiet locally generated music; music_only uses local instrumental audio only."),motionCues:z.array(z.object({action:z.enum(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),speed:z.number().min(0.5).max(2).optional(),intensity:z.number().min(0).max(1.5).optional(),blendSeconds:z.number().min(0).max(1).optional(),blendCurve:z.enum(["smoothstep","smootherstep"]).optional().describe("Motion cue transition easing; smootherstep has zero first and second derivatives at both ends.")})).max(64).optional(),propInteractions:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),propId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),propType:z.enum(["book","ball","box","cup","flower","wand","generic"]),state:z.enum(["approach","reach","touch","grip","transfer","release"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),hand:z.enum(["left","right"]).optional(),gripOffset:z.array(z.number().min(-0.5).max(0.5)).length(3).optional().describe("Palm-local prop offset X/Y/Z."),gripRotation:z.array(z.number().min(-3.141592653589793).max(3.141592653589793)).length(3).optional().describe("Palm-local Euler rotation in radians."),restitution:z.number().min(0).max(0.9).optional().describe("Ground bounce coefficient for a released prop."),friction:z.number().min(0).max(0.9).optional().describe("Ground contact friction for a released prop.")})).max(16).optional(),handCues:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),hand:z.enum(["left","right"]),pose:z.enum(["open","fist","point","grip","pinch","wave"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),fingerCurls:z.array(z.number().min(0).max(1)).length(5).optional()})).max(64).optional(),cameraCues:z.array(z.object({shot:z.enum(["wide","medium","close-up","over-shoulder","orbit","tracking"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),targetActorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i).optional()})).max(32).optional(),
    cameraPathCues:z.array(z.object({startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),waypoints:z.array(z.object({x:z.number().min(-20).max(20),y:z.number().min(-20).max(20),z:z.number().min(0.2).max(20),targetX:z.number().min(-20).max(20),targetY:z.number().min(-20).max(20),targetZ:z.number().min(-20).max(20),zoom:z.number().min(0.65).max(1.6).optional()})).min(2).max(12)})).max(12).optional(),
    armTargets:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),hand:z.enum(["left","right"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),targetX:z.number().min(-4).max(4),targetZ:z.number().min(0.25).max(4.8),poleX:z.number().min(-5).max(5).optional(),poleZ:z.number().min(0).max(6).optional()})).max(64).optional(),
    legTargets:z.array(z.object({actorId:z.string().regex(/^[a-z0-9_-]{1,64}$/i),leg:z.enum(["left","right"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional(),targetY:z.number().min(-3).max(3),targetZ:z.number().min(0.08).max(3.5),poleY:z.number().min(-5).max(5).optional(),poleZ:z.number().min(0).max(6).optional()})).max(64).optional(),
    leadGazeTarget:z.string().regex(/^(speaker|camera|[a-z0-9_-]{1,64})$/i).optional(),
    expressionCues:z.array(z.object({expression:z.enum(["happy","sad","surprised","angry","thinking","neutral"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional()})).max(64).optional(),lookPreset:z.enum(["cinematic","warm","night","magic","studio","dramatic","softbox","golden-hour"]).optional(),particleEffect:z.enum(["none","magic","sparkles","dust","rain"]).optional(),renderFx:z.object({motionBlur:z.boolean().optional(),motionBlurShutter:z.number().min(0).max(1).optional(),useHdri:z.boolean().optional(),hdriPath:z.string().max(1024).optional(),hdriStrength:z.number().min(0).max(5).optional(),hdriRotation:z.number().min(-360).max(360).optional(),softShadowScale:z.number().min(0.25).max(3).optional(),materialDetail:z.object({scale:z.number().min(0.25).max(3).optional(),normalStrength:z.number().min(0).max(2).optional(),roughnessVariation:z.number().min(0).max(0.5).optional(),normalMapPath:z.string().max(1024).optional(),normalMapStrength:z.number().min(0).max(2).optional(),roughnessMapPath:z.string().max(1024).optional()}).optional(),renderQuality:z.object({samples:z.number().int().min(12).max(128).optional(),denoise:z.boolean().optional(),adaptiveSampling:z.boolean().optional(),noiseThreshold:z.number().min(0.005).max(0.1).optional()}).optional(),ambientOcclusion:z.object({strength:z.number().min(0).max(0.65).optional(),distance:z.number().min(0.02).max(2).optional()}).optional(),particles:z.object({count:z.number().int().min(4).max(100).optional(),speed:z.number().min(0.1).max(4).optional(),wind:z.number().min(-2).max(2).optional(),drag:z.number().min(0).max(3).optional(),restitution:z.number().min(0).max(0.9).optional()}).optional(),volumetricDensity:z.number().min(0).max(0.08).optional(),volumetricAnisotropy:z.number().min(-0.8).max(0.8).optional(),volumetricEmission:z.number().min(0).max(2).optional(),terrain:z.object({enabled:z.boolean().optional(),strength:z.number().min(0).max(1.5).optional(),scale:z.number().min(0.15).max(8).optional()}).optional(),suspension:z.object({enabled:z.boolean().optional(),stiffness:z.number().min(4).max(80).optional(),damping:z.number().min(0.2).max(18).optional(),wheelBase:z.number().min(1.2).max(4).optional(),trackWidth:z.number().min(0.8).max(2.5).optional(),travel:z.number().min(0.04).max(0.35).optional()}).optional(),colorGrade:z.object({exposure:z.number().min(-3).max(3).optional(),gamma:z.number().min(0.8).max(1.2).optional(),look:z.enum(["AgX - Medium High Contrast","AgX - High Contrast","AgX - Medium Low Contrast","AgX - Base Contrast"]).optional()}).optional()}).optional(),rigProfile:z.enum(["stylized","chibi","heroic","athletic","long-limbed","miniature"]).optional(),assetProvenance:z.array(z.record(z.string(),z.unknown())).max(64).optional(),actors:z.array(z.object({id:z.string().regex(/^[a-z0-9_-]{1,64}$/i),gazeTarget:z.string().regex(/^(camera|lead|[a-z0-9_-]{1,64})$/i).optional(),action:z.enum(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]).optional(),expression:z.enum(["happy","sad","surprised","angry","thinking","neutral"]).optional(),positionX:z.number().min(-4).max(4).optional(),scale:z.number().min(0.55).max(0.95).optional(),rigProfile:z.enum(["stylized","chibi","heroic","athletic","long-limbed","miniature"]).optional(),palette:z.object({body:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),hair:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),clothing:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),accent:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()}).optional(),dialogue:z.string().max(1000).optional(),dialogueStartSeconds:z.number().min(0).max(30).optional(),dialogueDurationSeconds:z.number().min(0.1).max(30).optional(),actionCues:z.array(z.object({action:z.enum(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional()})).max(64).optional(),mouthCues:z.array(z.object({start:z.number().min(0).max(30),end:z.number().min(0.01).max(30),shape:z.enum(["A","B","C","D","E","F","G","H","X"])})).max(1000).optional(),expressionCues:z.array(z.object({expression:z.enum(["happy","sad","surprised","angry","thinking","neutral"]),startSeconds:z.number().min(0).max(30),endSeconds:z.number().min(0.01).max(30),blendSeconds:z.number().min(0).max(1).optional()})).max(64).optional()})).max(3).optional()},
  },async(input:any)=>{
    const {jobId,sceneNumber,renderRuntime,renderMode,characterSpec,sceneSpec,characterAction,characterExpression,backgroundSpec,programmaticAudioMode,motionCues,propInteractions,handCues,expressionCues,cameraCues,cameraPathCues,armTargets,leadGazeTarget,legTargets,lookPreset,particleEffect,renderFx,rigProfile,assetProvenance,actors}=input;
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");
      if(job.stage!=="assets"&&job.stage!=="render")throw new Error("Rendering requires a job at assets or render stage.");
      const raw=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!raw)throw new Error("Media manifest not found.");
      const manifest=JSON.parse(raw) as Manifest;if(manifest.jobId!==jobId||!Array.isArray(manifest.voiceoverTracks)||!manifest.voiceoverTracks.length)throw new Error("Media manifest is invalid.");
      const selectedRenderRuntime=renderRuntime??manifest.renderRuntime;
      const base=mediaBase(env);const now=Date.now();const tracks:Track[]=[];
      const selectedTracks = sceneNumber === undefined ? manifest.voiceoverTracks : manifest.voiceoverTracks.filter((track) => track.sceneNumber === sceneNumber);
      if (!selectedTracks.length) throw new Error(sceneNumber === undefined ? "Media manifest contains no scenes." : `Scene ${sceneNumber} does not exist in the media manifest.`);
      const genericCharacterMode = renderMode === "generic_character" || manifest.renderMode === "generic_character";
      const multiCharacterMode = renderMode === "multi_character" || manifest.renderMode === "multi_character";
      const blender3dMode = renderMode === "blender_3d" || manifest.renderMode === "blender_3d";
      const providerFreeCharacterMode = genericCharacterMode || multiCharacterMode || blender3dMode;
      const programmaticMode = !providerFreeCharacterMode && manifest.renderMode === "programmatic";
      for(const sourceTrack of selectedTracks){
        const track = sceneNumber === undefined ? sourceTrack : { ...sourceTrack, startSeconds: 0 };
        if (programmaticMode || providerFreeCharacterMode) {
          if (typeof track.narrationText !== "string") throw new Error(`Scene ${track.sceneNumber} is missing narration text for the provider-free renderer.`);
          if (programmaticMode && typeof track.visualTheme !== "string") throw new Error(`Scene ${track.sceneNumber} is missing its programmatic visual theme.`);
          const genericFields:Record<string,unknown> = genericCharacterMode || blender3dMode ? { characterSpec: characterSpec ?? track.characterSpec, characterAction: characterAction ?? track.characterAction ?? "idle", characterExpression: characterExpression ?? track.characterExpression ?? "happy", backgroundSpec: backgroundSpec ?? track.backgroundSpec, ...(blender3dMode ? { motionCues: motionCues ?? track.motionCues, propInteractions: propInteractions ?? track.propInteractions, handCues: handCues ?? track.handCues, expressionCues: expressionCues ?? track.expressionCues, cameraCues: cameraCues ?? track.cameraCues, cameraPathCues: cameraPathCues ?? track.cameraPathCues, armTargets: armTargets ?? track.armTargets, legTargets: legTargets ?? track.legTargets, leadGazeTarget: leadGazeTarget ?? track.leadGazeTarget, lookPreset: lookPreset ?? track.lookPreset, particleEffect: particleEffect ?? track.particleEffect, renderFx: renderFx ?? track.renderFx, rigProfile: rigProfile ?? track.rigProfile, assetProvenance: assetProvenance ?? track.assetProvenance, actors: actors ?? track.actors } : {}) } : multiCharacterMode ? { sceneSpec: sceneSpec ?? track.sceneSpec } : {};
          if (genericCharacterMode && (!genericFields.characterSpec || typeof genericFields.characterSpec !== "object" || Array.isArray(genericFields.characterSpec))) throw new Error(`Scene ${track.sceneNumber} requires a generic character specification.`);
          if (multiCharacterMode && (!genericFields.sceneSpec || typeof genericFields.sceneSpec !== "object" || Array.isArray(genericFields.sceneSpec))) throw new Error(`Scene ${track.sceneNumber} requires a character sceneSpec with 1 to 4 characters.`);
          if (track.audioArtifactRef) {
            const akey = audioKey(userId, jobId, track.sceneNumber);
            if (!await env.OAUTH_KV.get(akey)) throw new Error(`Scene ${track.sceneNumber} narration audio artifact is missing.`);
            const at = randomToken();
            await env.OAUTH_KV.put(audioGrantKey(at), JSON.stringify({ audioKey: akey, userId, jobId, sceneNumber: track.sceneNumber, expiresAt: now + 3600000 }), { expirationTtl: 3600 });
            tracks.push({ ...track, audioUrl: new URL(`/media/audio/${at}`, base).toString(), ...genericFields });
          } else {
            tracks.push({ ...track, ...genericFields });
          }
          continue;
        }
        const hasFlowClip = typeof track.googleFlowAssetPath === "string";
        if(!track.audioArtifactRef||(!hasFlowClip&&!track.imageArtifactRef))throw new Error(`Scene ${track.sceneNumber} needs generated voiceover and either a Google Flow clip or generated image.`);
        const akey=audioKey(userId,jobId,track.sceneNumber), ikey=imageKey(userId,jobId,track.sceneNumber);
        if(!await env.OAUTH_KV.get(akey))throw new Error(`Scene ${track.sceneNumber} voiceover artifact is missing.`);
        if(!hasFlowClip&&!await env.OAUTH_KV.get(ikey))throw new Error(`Scene ${track.sceneNumber} image artifact is missing.`);
        const at=randomToken();
        await env.OAUTH_KV.put(audioGrantKey(at),JSON.stringify({audioKey:akey,userId,jobId,sceneNumber:track.sceneNumber,expiresAt:now+3600000}),{expirationTtl:3600});
        const mediaTrack = {...track,audioUrl:new URL(`/media/audio/${at}`,base).toString()};
        if(hasFlowClip) tracks.push(mediaTrack);
        else {
          const it=randomToken();
          await env.OAUTH_KV.put(imageGrantKey(it),JSON.stringify({imageKey:ikey,userId,jobId,sceneNumber:track.sceneNumber,expiresAt:now+3600000}),{expirationTtl:3600});
          tracks.push({...mediaTrack,imageUrl:new URL(`/media/image/${it}`,base).toString()});
        }
      }
      const endpoint=rendererBase(env);
      const selectedTrack = selectedTracks[0];
      const renderManifest:Manifest={
        ...manifest,
        ...(selectedRenderRuntime?{renderRuntime:selectedRenderRuntime}:{}),
        voiceoverTracks:tracks,
        ...(genericCharacterMode ? { renderMode: "generic_character", enableAiMotion: false, requireAiMotionForAllScenes: false, ...(programmaticAudioMode ? { programmaticAudioMode } : {}) } : blender3dMode ? { renderMode: "blender_3d", enableAiMotion: false, requireAiMotionForAllScenes: false, ...(programmaticAudioMode ? { programmaticAudioMode } : {}) } : multiCharacterMode ? { renderMode: "multi_character", enableAiMotion: false, requireAiMotionForAllScenes: false, ...(programmaticAudioMode ? { programmaticAudioMode } : {}) } : programmaticMode ? { renderMode: "programmatic", enableAiMotion: false, requireAiMotionForAllScenes: false, ...(programmaticAudioMode ? { programmaticAudioMode } : {}) } : {
          enableAiMotion: !tracks.some(track => typeof track.googleFlowAssetPath === "string"),
          requireAiMotionForAllScenes: !tracks.some(track => typeof track.googleFlowAssetPath === "string"),
        }),
        ...(sceneNumber === undefined ? {} : { subtitles: { format: "srt", content: `1\n00:00:00,000 --> ${formatSrtTime(selectedTrack.durationSeconds)}\n${String(selectedTrack.narrationText ?? "").trim()}\n` } }),
      };
      const upstream=await fetch(new URL("/render",endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({jobId,manifest:renderManifest}),signal:AbortSignal.timeout(30_000)});
      if(upstream.status!==202)throw await rendererFailure(upstream,"External renderer returned");
      const result=await upstream.json() as Record<string,unknown>;
      // Persist the exact provider-free render configuration for later revisions,
      // while keeping short-lived media grant URLs out of the durable manifest.
      const persistedTracks=manifest.voiceoverTracks.map(original=>{
        const renderedTrack=tracks.find(item=>item.sceneNumber===original.sceneNumber);
        if(!renderedTrack)return original;
        const {audioUrl,...durableTrack}=renderedTrack;
        return durableTrack;
      });
      const persistedManifest={
        ...manifest,
        ...(renderManifest.renderRuntime?{renderRuntime:renderManifest.renderRuntime}:{}),
        ...(renderManifest.renderMode?{renderMode:renderManifest.renderMode}:{}),
        ...(renderManifest.enableAiMotion===false?{enableAiMotion:false}:{}),
        ...(renderManifest.requireAiMotionForAllScenes===false?{requireAiMotionForAllScenes:false}:{}),
        ...(renderManifest.programmaticAudioMode?{programmaticAudioMode:renderManifest.programmaticAudioMode}:{}),
        voiceoverTracks:persistedTracks
      };
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(persistedManifest),{expirationTtl:30*24*60*60});
      job.stage="render";job.artifacts={...job.artifacts,videoPreview:`renderer://${jobId}`};job.updatedAt=new Date().toISOString();
      await env.OAUTH_KV.put(jobKey(userId,jobId),JSON.stringify(job),{expirationTtl:30*24*60*60});
      return response({jobId,status:"queued",rendererResult:result,note:"Rendering runs asynchronously. Call get_video_render_status until status is preview_ready; YouTube upload and publishing have not been performed."});
    }catch(e){return failure(e);}
  });

  server.registerTool("get_video_render_status",{
    description:"Poll the external video renderer for a job's queued/rendering/preview_ready/failed status. Moves the job to review only after the renderer confirms a ready preview.",
    inputSchema:{jobId:z.string().uuid()},
  },async({jobId})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const raw=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!raw)throw new Error("Video job not found or expired.");
      const job=JSON.parse(raw) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");
      if(job.stage!=="render"&&job.stage!=="review")throw new Error("Video job is not in the render/review stage.");
      const base=rendererBase(env);
      const upstream=await fetch(new URL(`/jobs/${jobId}`,base),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(30_000)});
      if(!upstream.ok)throw new Error(`Renderer status API returned HTTP ${upstream.status}.`);
      const status=await upstream.json() as {status?:string;error?:string;previewPath?:string;byteLength?:number;durationSeconds?:number;sceneCount?:number;revision?:number};
      if(status.status==="preview_ready"){
        job.stage="review";job.updatedAt=new Date().toISOString();
        job.artifacts={...job.artifacts,videoPreview:`renderer://${jobId}`};
        await env.OAUTH_KV.put(jobKey(userId,jobId),JSON.stringify(job),{expirationTtl:30*24*60*60});
      }
      if(status.status==="failed")throw new Error(status.error??"External FFmpeg render failed.");
      return response({jobId,status:status.status??"unknown",stage:job.stage,byteLength:status.byteLength,durationSeconds:status.durationSeconds,sceneCount:status.sceneCount,revision:status.revision,note:status.status==="preview_ready"?"Preview is ready for review. Call create_video_preview_link to watch it.": "Rendering is still in progress."});
    }catch(e){return failure(e);}
  });

  server.registerTool("inspect_video_render",{
    description:"Inspect an owned private preview without downloading it: returns ffprobe container/stream metadata and three representative JPEG frames (start, middle, end). Available only after the render is preview_ready. Frame images are returned as base64 JPEG data.",
    inputSchema:{jobId:z.string().uuid()},
  },async({jobId})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const raw=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!raw)throw new Error("Video job not found or expired.");
      const job=JSON.parse(raw) as Job;if(job.userId!==userId||job.stage!=="review")throw new Error("A completed private preview owned by this account is required.");
      const upstream=await fetch(new URL(`/jobs/${jobId}/inspect`,rendererBase(env)),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(90_000)});
      if(!upstream.ok)throw new Error(`Renderer inspection returned HTTP ${upstream.status}: ${(await upstream.text()).slice(0,500)}`);
      const inspection=await upstream.json() as Record<string,unknown>;
      return response(inspection);
    }catch(e){return failure(e);}
  });

  server.registerTool("edit_video_subtitles",{
    description:"Submit revised SRT subtitle text for an existing preview and queue an FFmpeg re-render. This initial editing workflow supports subtitle changes only.",
    inputSchema:{jobId:z.string().uuid(),subtitleSrt:z.string().min(1).max(200000)},
  },async({jobId,subtitleSrt})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const raw=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!raw)throw new Error("Video job not found or expired.");
      const job=JSON.parse(raw) as Job;if(job.userId!==userId||job.stage!=="review")throw new Error("A rendered preview for this account is required before editing.");
      const base=rendererBase(env);
      const upstream=await fetch(new URL(`/preview/${jobId}`,base),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({edits:{subtitleSrt}}),signal:AbortSignal.timeout(30_000)});
      if(upstream.status!==202)throw await rendererFailure(upstream,"Renderer edit endpoint returned");
      const result=await upstream.json() as Record<string,unknown>;
      job.stage="render";job.updatedAt=new Date().toISOString();
      await env.OAUTH_KV.put(jobKey(userId,jobId),JSON.stringify(job),{expirationTtl:30*24*60*60});
      return response({jobId,status:"rendering",rendererResult:result,note:"Subtitle revision queued. Poll get_video_render_status before opening the updated preview."});
    }catch(e){return failure(e);}
  });


  server.registerTool("revise_video_scene",{
    description:"Apply a targeted scene revision to an existing private video project, persist an immutable manifest revision, and queue a private FFmpeg re-render. Supports narration, captions, actions, expressions, character specs, multi-character scene specs and backgrounds. Never publishes.",
    inputSchema:{
      jobId:z.string().uuid(),sceneNumber:z.number().int().positive(),
      patch:ScenePatchSchema.default({}),
      instructions:z.string().trim().min(3).max(2000).optional().describe("Natural-language direction for a free-only AI scene revision; paid fallback is disabled."),    },
  },async({jobId,sceneNumber,patch,instructions})=>{
    let scenePatch=patch;
    let aiRevisionInfo: { tier: string; model: string; paidFallbackAllowed: false } | undefined;
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");
      let rendererStatus:string|undefined;
      if(job.stage==="render"){
        const statusResponse=await fetch(new URL(`/jobs/${jobId}`,rendererBase(env)),{headers:{Authorization:`Bearer ${rendererApiKey(env)}`},signal:AbortSignal.timeout(30000)});
        if(!statusResponse.ok)throw new Error(`Renderer status API returned HTTP ${statusResponse.status}; failed-job retry was not started.`);
        const statusPayload=await statusResponse.json() as {status?:string};rendererStatus=statusPayload.status;
      }
      if(!canReviseVideoJob(job.stage,rendererStatus))throw new Error("A completed private preview or a confirmed failed render is required before revising. Active and unverified jobs cannot be overwritten.");
      const rawManifest=await env.OAUTH_KV.get(manifestKey(userId,jobId));if(!rawManifest)throw new Error("Video manifest not found.");
      const manifest=JSON.parse(rawManifest) as Manifest;const subtitlesFollowNarration=manifest.subtitles.content===buildNarrationSrt(manifest.voiceoverTracks);const track=manifest.voiceoverTracks.find(t=>t.sceneNumber===sceneNumber);if(!track)throw new Error("Scene not found in video manifest.");
      if(instructions){
        const revised=await callAiProvider(env,[
          {role:"system",content:"You revise one scene in a provider-free animated video. Return JSON only with one object property patch. Allowed patch fields: narrationText (string), onScreenText (string), durationSeconds (integer 3-30), characterAction (idle,wave,talk,walk,run,jump,dance,point,turn,sit), characterExpression (happy,sad,surprised,angry,thinking,neutral), backgroundSpec (object), sceneSpec (object), programmaticAudioMode (narration_with_music,music_only,silent). Only change fields requested. Preserve all existing character IDs, dialogue wording, character identities, and unrelated scene content. Never invent new dialogue. If narration is changed, keep it faithful to the existing script. Do not output subtitleSrt."},
          {role:"user",content:JSON.stringify({instructions,currentScene:{sceneNumber:track.sceneNumber,durationSeconds:track.durationSeconds,narrationText:track.narrationText,onScreenText:track.onScreenText,characterAction:track.characterAction,characterExpression:track.characterExpression,backgroundSpec:track.backgroundSpec,sceneSpec:track.sceneSpec}})}
        ],{temperature:0.2,maxOutputTokens:2500,allowPaidFallback:false});
        aiRevisionInfo={tier:revised.provider,model:revised.model,paidFallbackAllowed:false};
        const generated=z.object({patch:ScenePatchSchema}).parse(revised.value).patch;
        if(!Object.keys(generated).length)throw new Error("The scene revision provider returned no changes.");
        scenePatch=ScenePatchSchema.parse({...scenePatch,...generated});
      }
      const pendingMix=manifest.voiceoverTracks.find(item=>item.audioArtifactRef==="pending-dialogue-mix");if(pendingMix)throw new Error("Scene "+pendingMix.sceneNumber+" has speaker audio that has not been mixed. Call mix_video_scene_dialogue for every changed multi-speaker scene before revising.");
      for(const item of manifest.voiceoverTracks){const speakers=Array.isArray(item.dialogueAudioTracks)?item.dialogueAudioTracks as Array<Record<string,unknown>>:[];const cast=getTrackCast(item);const unaligned=speakers.find(speaker=>!cast.some(actor=>(actor.id===speaker.characterId||actor.character&&typeof actor.character==="object"&&(actor.character as Record<string,unknown>).id===speaker.characterId)&&Array.isArray(actor.mouthCues)&&actor.mouthCues.length>0));if(unaligned)throw new Error("Scene "+item.sceneNumber+" speaker "+String(unaligned.characterId)+" has no lip-sync cues. Call align_video_scene_lipsync for every speaker before revising.");}
      if(scenePatch.narrationText&&scenePatch.narrationText!==track.narrationText&&track.audioArtifactRef)throw new Error("Narration changed but the scene still has an older voice track. Call synthesize_video_scene_voice with the revised text first, then call revise_video_scene again.");
      if(scenePatch.sceneSpec){
        const oldCast=Array.isArray((track.sceneSpec as Record<string,unknown>)?.characters)?(track.sceneSpec as {characters:Array<Record<string,unknown>>}).characters:[];
        const newCast=Array.isArray((scenePatch.sceneSpec as Record<string,unknown>).characters)?(scenePatch.sceneSpec as {characters:Array<Record<string,unknown>>}).characters:oldCast;
        const oldDialogue=new Map<string,string>(oldCast.map(actor=>[String(actor.id??""),String(actor.dialogue??"")] as const));
        const nextDialogue=new Map<string,string>(newCast.map(actor=>[String(actor.id??""),String(actor.dialogue??"")] as const));
        const changedIds=new Set([...oldDialogue.keys(),...nextDialogue.keys()].filter(id=>oldDialogue.get(id)!==nextDialogue.get(id)));
        if(changedIds.size){
          const savedSpeakers=new Map<string,string>((Array.isArray(track.dialogueAudioTracks)?track.dialogueAudioTracks as Array<Record<string,unknown>>:[]).map(item=>[String(item.characterId??""),String(item.text??"")] as const));
          const changedDialogue=[...changedIds].some(id=>{const expected=nextDialogue.get(id)??"";return expected?savedSpeakers.get(id)!==expected:savedSpeakers.has(id);});
          if(changedDialogue&&savedSpeakers.size)throw new Error("Character dialogue does not match saved speaker audio. Re-synthesize changed speakers with revised text; call remove_video_scene_speaker_voice for removed speakers; mix remaining dialogue, align lip sync, then call revise_video_scene again.");
          if(changedDialogue&&track.audioArtifactRef)throw new Error("Character dialogue changed while this scene has narration-only audio. Re-synthesize the revised scene narration or remove the old audio before applying the cast change.");
        }
      }
      const {subtitleSrt,sceneSpec:sceneSpecPatch,programmaticAudioMode,...trackPatch}=scenePatch;
      Object.assign(track,trackPatch);
      if(scenePatch.characterSpec){manifest.renderMode=manifest.renderMode==="blender_3d"?"blender_3d":"generic_character";manifest.enableAiMotion=false;manifest.requireAiMotionForAllScenes=false;}
      if(sceneSpecPatch){manifest.renderMode="multi_character";manifest.enableAiMotion=false;manifest.requireAiMotionForAllScenes=false;}
      if(programmaticAudioMode)manifest.programmaticAudioMode=programmaticAudioMode;
      if(sceneSpecPatch){const existing=track.sceneSpec&&typeof track.sceneSpec==="object"?track.sceneSpec as Record<string,unknown>:{};const merged={...existing,...sceneSpecPatch};for(const key of ["cameraSpec","backgroundSpec"]){const incoming=sceneSpecPatch[key],prior=existing[key];if(incoming&&typeof incoming==="object"&&prior&&typeof prior==="object")merged[key]={...(prior as Record<string,unknown>),...(incoming as Record<string,unknown>)};}track.sceneSpec=merged;}
      const activeSceneSpec=track.sceneSpec&&typeof track.sceneSpec==="object"?track.sceneSpec as Record<string,unknown>:null;
      const activeCast=activeSceneSpec&&Array.isArray(activeSceneSpec.characters)?activeSceneSpec.characters as Array<Record<string,unknown>>:[];
      if(scenePatch.backgroundSpec&&activeSceneSpec)activeSceneSpec.backgroundSpec=scenePatch.backgroundSpec;
      if(scenePatch.cameraCues)track.cameraCues=scenePatch.cameraCues;
      if(scenePatch.cameraPathCues)track.cameraPathCues=scenePatch.cameraPathCues;
      if(scenePatch.armTargets)track.armTargets=scenePatch.armTargets;if(scenePatch.legTargets)track.legTargets=scenePatch.legTargets;
      if(scenePatch.leadGazeTarget)track.leadGazeTarget=scenePatch.leadGazeTarget;
      if(scenePatch.handCues)track.handCues=scenePatch.handCues;
      if(scenePatch.expressionCues)track.expressionCues=scenePatch.expressionCues;
      if(scenePatch.rigProfile)track.rigProfile=scenePatch.rigProfile;
      if(scenePatch.lookPreset)track.lookPreset=scenePatch.lookPreset;
      if(scenePatch.particleEffect)track.particleEffect=scenePatch.particleEffect;
      if(scenePatch.renderFx)track.renderFx={...(track.renderFx??{}),...scenePatch.renderFx};
      if(scenePatch.assetProvenance)track.assetProvenance=scenePatch.assetProvenance;
      if(scenePatch.characterSpec&&activeCast[0])activeCast[0].character=scenePatch.characterSpec;
      if(scenePatch.characterAction&&activeCast[0])activeCast[0].action=scenePatch.characterAction;
      if(scenePatch.characterExpression&&activeCast[0])activeCast[0].expression=scenePatch.characterExpression;
      if(subtitleSrt)manifest.subtitles.content=subtitleSrt;
      else if(subtitlesFollowNarration&&(scenePatch.narrationText!==undefined||scenePatch.durationSeconds!==undefined))manifest.subtitles.content=buildNarrationSrt(manifest.voiceoverTracks);
      let cursor=0;for(const item of [...manifest.voiceoverTracks].sort((a,b)=>a.sceneNumber-b.sceneNumber)){item.startSeconds=cursor;cursor+=item.durationSeconds;}
      const base=mediaBase(env),now=Date.now();
      const renderTracks=[];
      for(const item of manifest.voiceoverTracks){
        if(item.audioArtifactRef){
          const akey=audioKey(userId,jobId,item.sceneNumber);
          if(!await env.OAUTH_KV.get(akey))throw new Error("Scene "+item.sceneNumber+" narration audio artifact is missing.");
          const token=randomToken();
          await env.OAUTH_KV.put(audioGrantKey(token),JSON.stringify({audioKey:akey,userId,jobId,sceneNumber:item.sceneNumber,expiresAt:now+3600000}),{expirationTtl:3600});
          renderTracks.push({...item,audioUrl:new URL("/media/audio/"+token,base).toString()});
        }else renderTracks.push(item);
      }
      const persistedTracks=manifest.voiceoverTracks.map(({audioUrl,...item})=>item);
      const persistedManifest={...manifest,voiceoverTracks:persistedTracks};
      const renderManifest={...persistedManifest,voiceoverTracks:renderTracks};
      const endpoint=rendererBase(env);
      const upstream=await fetch(new URL(`/preview/${jobId}`,endpoint),{method:"POST",headers:{Authorization:`Bearer ${rendererApiKey(env)}`,"Content-Type":"application/json"},body:JSON.stringify({manifest:renderManifest,edits:{}}),signal:AbortSignal.timeout(30000)});
      if(upstream.status!==202)throw await rendererFailure(upstream,"Scene revision renderer returned");
      const queued=await upstream.json() as Record<string,unknown>;
      const revision=(job.revision??1)+1;
      await env.OAUTH_KV.put(revisionKey(userId,jobId,revision),JSON.stringify({revision,parentRevision:revision-1,sceneNumber,patch:scenePatch,manifest:persistedManifest,createdAt:new Date().toISOString()}),{expirationTtl:30*24*60*60});
      await env.OAUTH_KV.put(manifestKey(userId,jobId),JSON.stringify(persistedManifest),{expirationTtl:30*24*60*60});
      job.stage="render";job.revision=revision;job.updatedAt=new Date().toISOString();
      await env.OAUTH_KV.put(jobKey(userId,jobId),JSON.stringify(job),{expirationTtl:30*24*60*60});
      return response({jobId,revision,sceneNumber,status:"rendering",rendererResult:queued,...(aiRevisionInfo?{aiRevision:aiRevisionInfo}:{}),note:"Targeted scene revision queued. Poll get_video_render_status; previous project revision remains recorded. Private preview only."});
    }catch(e){return failure(e);}
  });

  server.registerTool("list_video_revisions",{
    description:"List immutable scene-manifest revisions for a private video project owned by the authenticated user.",
    inputSchema:{jobId:z.string().uuid()},
  },async({jobId})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");
      const prefix=`youtube:video-revision:${userId}:${jobId}:`;
      const listed=await env.OAUTH_KV.list({prefix,limit:50});
      const revisions=await Promise.all(listed.keys.map(async key=>{const raw=await env.OAUTH_KV.get(key.name);if(!raw)return null;const item=JSON.parse(raw) as {revision:number;sceneNumber:number;createdAt:string;patch:Record<string,unknown>};return {revision:item.revision,sceneNumber:item.sceneNumber,createdAt:item.createdAt,changedFields:Object.keys(item.patch||{})};}));
      const presentRevisions=revisions.filter((item):item is {revision:number;sceneNumber:number;createdAt:string;changedFields:string[]}=>item!==null);
      return response({jobId,revisions:presentRevisions.sort((a,b)=>a.revision-b.revision)});
    }catch(e){return failure(e);}
  });
  server.registerTool("get_video_revision",{
    description:"Retrieve a specific immutable scene-manifest revision for the authenticated user's private video project.",
    inputSchema:{jobId:z.string().uuid(),revision:z.number().int().positive()},
  },async({jobId,revision})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const rawJob=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!rawJob)throw new Error("Video job not found or expired.");
      const job=JSON.parse(rawJob) as Job;if(job.userId!==userId)throw new Error("Video job does not belong to this account.");
      const raw=await env.OAUTH_KV.get(revisionKey(userId,jobId,revision));if(!raw)throw new Error("Requested revision was not found or has expired.");
      return response(JSON.parse(raw));
    }catch(e){return failure(e);}
  });
  server.registerTool("create_video_preview_link",{
    description:"Issue a short-lived private preview URL for the rendered MP4. Treat the URL as a bearer secret.",
    inputSchema:{jobId:z.string().uuid()},
  },async({jobId})=>{
    try{
      const userId=authProps?.userId;if(!userId)throw new Error("Authentication required.");
      const raw=await env.OAUTH_KV.get(jobKey(userId,jobId));if(!raw)throw new Error("Video job not found or expired.");
      const job=JSON.parse(raw) as Job;if(job.userId!==userId||job.stage!=="review")throw new Error("A rendered preview for this account was not found.");
      const base=mediaBase(env);rendererBase(env);
      const token=randomToken(),expiresAt=Date.now()+10*60*1000;
      await env.OAUTH_KV.put(previewGrantKey(token),JSON.stringify({userId,jobId,expiresAt}),{expirationTtl:600});
      return response({jobId,url:new URL(`/media/preview/${token}`,base).toString(),expiresAt:new Date(expiresAt).toISOString(),expiresInSeconds:600,note:"Private preview link; no YouTube upload or publication has occurred."});
    }catch(e){return failure(e);}
  });
}

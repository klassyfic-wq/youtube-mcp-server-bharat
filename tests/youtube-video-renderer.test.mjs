import test from "node:test";
import assert from "node:assert/strict";
import { registerVideoRendererTools, handleVideoPreviewRequest, handleShortsPreviewRequest } from "../src/youtube-video-renderer-tools.ts";

function fakeServer(){const handlers=new Map();return{handlers,registerTool(name,_config,handler){handlers.set(name,handler);}};}
function fakeKv(){const values=new Map();return{values,async get(k){return values.get(k)??null;},async put(k,v){values.set(k,v);},async delete(k){values.delete(k);}};}
function parse(r){return JSON.parse(r.content[0].text);}
const userId="render-user",jobId="6a7e8d3f-3a12-4b7d-8f41-5e4a2d9c0b11";
function seed(kv){
  kv.values.set(`youtube:video-job:${userId}:${jobId}`,JSON.stringify({jobId,userId,stage:"assets",artifacts:{},updatedAt:new Date().toISOString()}));
  kv.values.set(`youtube:video-media-manifest:${userId}:${jobId}`,JSON.stringify({jobId,aspectRatio:"16:9",voiceoverTracks:[{sceneNumber:1,startSeconds:0,durationSeconds:8,narrationText:"नमस्कार",audioArtifactRef:"kv://audio",imageArtifactRef:"kv://image"}],subtitles:{format:"srt",content:"1\n00:00:00,000 --> 00:00:08,000\nनमस्कार\n"}}));
  kv.values.set(`youtube:video-audio:${userId}:${jobId}:1`,"audio");
  kv.values.set(`youtube:video-image:${userId}:${jobId}:1`,"image");
}
const auth={userId,name:"Test",email:"test@example.com",accessToken:""};
const env={OAUTH_KV:null,MEDIA_BASE_URL:"https://worker.example.test",RENDERER_API_URL:"https://renderer.example.test",RENDERER_API_KEY:"renderer-secret"};

test("renderer tool sends scene assets to async FFmpeg service and polls completion",async()=>{
  const kv=fakeKv();seed(kv);const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
  const originalFetch=globalThis.fetch;let sent;
  globalThis.fetch=async(url,init)=>{
    const target=new URL(url);
    assert.equal(target.origin,env.RENDERER_API_URL);
    assert.equal(new Headers(init.headers).get("Authorization"),"Bearer renderer-secret");
    if(target.pathname==="/render"){sent=JSON.parse(init.body);return new Response(JSON.stringify({jobId,status:"queued"}),{status:202});}
    if(target.pathname===`/jobs/${jobId}`)return new Response(JSON.stringify({status:"preview_ready",byteLength:1234,durationSeconds:8,sceneCount:1,revision:1}),{status:200});
    if(target.pathname===`/preview/${jobId}`&&init.method==="POST")return new Response(JSON.stringify({jobId,status:"rendering"}),{status:202});
    if(target.pathname===`/preview/${jobId}`)return new Response(new Uint8Array([0,0,0,1]),{status:200,headers:{"content-type":"video/mp4"}});
    throw new Error("Unexpected renderer path");
  };
  try{
    const queued=parse(await server.handlers.get("render_video_preview")({jobId}));
    assert.equal(queued.status,"queued");
    assert.equal(sent.manifest.voiceoverTracks[0].audioUrl.startsWith("https://worker.example.test/media/audio/"),true);
    assert.equal(sent.manifest.voiceoverTracks[0].imageUrl.startsWith("https://worker.example.test/media/image/"),true);
    assert.equal(sent.manifest.enableAiMotion,true);
    assert.equal(sent.manifest.requireAiMotionForAllScenes,true);
    assert.equal(JSON.parse(kv.values.get(`youtube:video-job:${userId}:${jobId}`)).stage,"render");
    const ready=parse(await server.handlers.get("get_video_render_status")({jobId}));
    assert.equal(ready.status,"preview_ready");
    assert.equal(JSON.parse(kv.values.get(`youtube:video-job:${userId}:${jobId}`)).stage,"review");
    const edit=parse(await server.handlers.get("edit_video_subtitles")({jobId,subtitleSrt:"1\n00:00:00,000 --> 00:00:08,000\nनमस्कार पुन्हा\n"}));
    assert.equal(edit.status,"rendering");
    const afterEdit=parse(await server.handlers.get("get_video_render_status")({jobId}));
    assert.equal(afterEdit.status,"preview_ready");
    const link=parse(await server.handlers.get("create_video_preview_link")({jobId}));
    const preview=await handleVideoPreviewRequest(new Request(link.url),{...env,OAUTH_KV:kv});
    assert.equal(preview.status,200);
    assert.equal(preview.headers.get("content-type"),"video/mp4");
  }finally{globalThis.fetch=originalFetch;}
});

test("renderer integration refuses to run when external runtime is not configured",async()=>{
  const kv=fakeKv();seed(kv);const server=fakeServer();
  registerVideoRendererTools(server,auth,{OAUTH_KV:kv,MEDIA_BASE_URL:env.MEDIA_BASE_URL});
  const result=await server.handlers.get("render_video_preview")({jobId});
  assert.equal(result.isError,true);
  assert.match(result.content[0].text,/External renderer is not configured/);
});


test("renderer tool can queue a single-scene preview from a multi-scene manifest", async () => {
  const kv = fakeKv(); seed(kv);
  const manifestKey = `youtube:video-media-manifest:${userId}:${jobId}`;
  const manifest = JSON.parse(kv.values.get(manifestKey));
  manifest.voiceoverTracks.push({ sceneNumber: 2, startSeconds: 8, durationSeconds: 5, narrationText: "दुसरे दृश्य", audioArtifactRef: "kv://audio-2", imageArtifactRef: "kv://image-2" });
  kv.values.set(manifestKey, JSON.stringify(manifest));
  kv.values.set(`youtube:video-audio:${userId}:${jobId}:2`, "audio-2");
  kv.values.set(`youtube:video-image:${userId}:${jobId}:2`, "image-2");
  const server = fakeServer(); registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).pathname === "/render") {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ jobId, status: "queued" }), { status: 202 });
    }
    throw new Error("Unexpected renderer path");
  };
  try {
    const queued = parse(await server.handlers.get("render_video_preview")({ jobId, sceneNumber: 1 }));
    assert.equal(queued.status, "queued");
    assert.equal(sent.manifest.voiceoverTracks.length, 1);
    assert.equal(sent.manifest.voiceoverTracks[0].sceneNumber, 1);
    assert.equal(sent.manifest.voiceoverTracks[0].startSeconds, 0);
    assert.equal(sent.manifest.enableAiMotion,true);
    assert.equal(sent.manifest.requireAiMotionForAllScenes,true);
    assert.match(sent.manifest.subtitles.content, /नमस्कार/);
    const missing = await server.handlers.get("render_video_preview")({ jobId, sceneNumber: 9 });
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /does not exist/);
  } finally { globalThis.fetch = originalFetch; }
});


test("renderer reuses the existing TTS endpoint and shared bearer secret", async () => {
  const kv = fakeKv(); seed(kv); const server = fakeServer();
  registerVideoRendererTools(server, auth, {
    OAUTH_KV: kv,
    MEDIA_BASE_URL: "https://worker.example.test",
    TTS_API_URL: "https://renderer.example.test/v1/audio/speech",
    TTS_API_KEY: "shared-renderer-secret",
  });
  const originalFetch = globalThis.fetch; let target;
  globalThis.fetch = async (url, init) => {
    target = new URL(url);
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer shared-renderer-secret");
    return new Response(JSON.stringify({ jobId, status: "queued" }), { status: 202 });
  };
  try {
    const queued = parse(await server.handlers.get("render_video_preview")({ jobId, sceneNumber: 1 }));
    assert.equal(queued.status, "queued");
    assert.equal(target.origin, "https://renderer.example.test");
    assert.equal(target.pathname, "/render");
  } finally { globalThis.fetch = originalFetch; }
});


test("authorized Shorts preview blocks missing human review before calling renderer", async () => {
  const kv = fakeKv();
  const server = fakeServer();
  registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("renderer must not be called"); };
  try {
    const result = await server.handlers.get("render_authorized_shorts_preview")({
      sourceVideoUrl: "https://storage.googleapis.com/rights-cleared/source.mp4",
      startSeconds: 12,
      endSeconds: 42,
      licenseMetadata: "youtube",
      licensedContent: false,
      contentOwnerClaimDisposition: "no_claim_reported",
      creatorPermissionConfirmed: true,
      thirdPartyAudioCleared: true,
      thirdPartyVisualsCleared: true,
      attributionPlan: "",
      authorizedSourceFileProvided: true,
      humanReviewConfirmed: false,
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /human review/);
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test("authorized Shorts preview sends only reviewed source and returns private preview link", async () => {
  const kv = fakeKv();
  const server = fakeServer();
  registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    assert.equal(target.origin, env.RENDERER_API_URL);
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer renderer-secret");
    if (target.pathname === "/v1/shorts/preview") {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({
        previewId: "0a7e8d3f-3a12-4b7d-8f41-5e4a2d9c0b11",
        status: "preview_ready",
        durationSeconds: 30,
        byteLength: 45678,
        aspectRatio: "9:16",
        published: false,
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (target.pathname === "/shorts-preview/0a7e8d3f-3a12-4b7d-8f41-5e4a2d9c0b11") {
      return new Response(new Uint8Array([0, 0, 0, 1]), { status: 200, headers: { "content-type": "video/mp4" } });
    }
    throw new Error("Unexpected Shorts renderer path: " + target.pathname);
  };
  try {
    const result = parse(await server.handlers.get("render_authorized_shorts_preview")({
      sourceVideoUrl: "https://storage.googleapis.com/rights-cleared/source.mp4",
      startSeconds: 12,
      endSeconds: 42,
      subtitlesSrt: "1\n00:00:00,000 --> 00:00:30,000\nनमस्कार\n",
      licenseMetadata: "youtube",
      licensedContent: false,
      contentOwnerClaimDisposition: "no_claim_reported",
      creatorPermissionConfirmed: true,
      thirdPartyAudioCleared: true,
      thirdPartyVisualsCleared: true,
      attributionPlan: "",
      authorizedSourceFileProvided: true,
      humanReviewConfirmed: true,
    }));
    assert.equal(sent.sourceVideoUrl, "https://storage.googleapis.com/rights-cleared/source.mp4");
    assert.equal(sent.startSeconds, 12);
    assert.equal(sent.endSeconds, 42);
    assert.match(sent.subtitlesSrt, /नमस्कार/);
    assert.equal(result.status, "preview_ready");
    const previewUrl = new URL(result.previewUrl);
    assert.equal(previewUrl.hostname, "worker.example.test");
    assert.equal(previewUrl.pathname.startsWith("/media/shorts-preview/"), true);
    assert.match(result.rightsReview, /not independently verified/);
    assert.match(result.note, /No YouTube upload/);
    assert.equal([...kv.values.keys()].some(key => key.startsWith("youtube:shorts-preview-grant:")), true);
    const playback = await handleShortsPreviewRequest(new Request(result.previewUrl), { ...env, OAUTH_KV: kv });
    assert.equal(playback.status, 200);
    assert.equal(playback.headers.get("content-type"), "video/mp4");
    assert.match(playback.headers.get("cache-control"), /private, no-store/);
  } finally { globalThis.fetch = originalFetch; }
});


test("renderer tool exposes generic character mode without requiring scene images", async () => {
  const kv = fakeKv(); seed(kv);
  const server = fakeServer(); registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).pathname === "/render") {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ jobId, status: "queued" }), { status: 202 });
    }
    throw new Error("Unexpected renderer path");
  };
  try {
    const queued = parse(await server.handlers.get("render_video_preview")({
      jobId, renderMode: "generic_character", characterSpec: { name: "Test Character", archetype: "human" }, characterAction: "talk", characterExpression: "happy"
    }));
    assert.equal(queued.status, "queued");
    assert.equal(sent.manifest.renderMode, "generic_character");
    assert.equal(sent.manifest.enableAiMotion, false);
    assert.equal(sent.manifest.requireAiMotionForAllScenes, false);
    assert.equal(sent.manifest.voiceoverTracks[0].characterAction, "talk");
    assert.equal(sent.manifest.voiceoverTracks[0].characterExpression, "happy");
    assert.equal(sent.manifest.voiceoverTracks[0].characterSpec.name, "Test Character");
    assert.match(sent.manifest.voiceoverTracks[0].audioUrl, /\/media\/audio\//);
    assert.equal(sent.manifest.voiceoverTracks[0].imageUrl, undefined);
  } finally { globalThis.fetch = originalFetch; }
});


test("renderer tool exposes a private Blender 3D character mode", async () => {
  const kv = fakeKv(); seed(kv);
  const server = fakeServer(); registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).pathname === "/render") {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ jobId, status: "queued" }), { status: 202 });
    }
    throw new Error("Unexpected renderer path");
  };
  try {
    const queued = parse(await server.handlers.get("render_video_preview")({
      jobId, renderMode: "blender_3d",
      characterSpec: { name: "Mitra 3D", archetype: "human", palette: { body: "#d9a06c", clothing: "#4e79a7" } },
      characterAction: "wave", characterExpression: "surprised",
      programmaticAudioMode: "narration_with_music"
    }));
    assert.equal(queued.status, "queued");
    assert.equal(sent.manifest.renderMode, "blender_3d");
    assert.equal(sent.manifest.enableAiMotion, false);
    assert.equal(sent.manifest.requireAiMotionForAllScenes, false);
    assert.equal(sent.manifest.voiceoverTracks[0].characterSpec.name, "Mitra 3D");
    assert.equal(sent.manifest.voiceoverTracks[0].characterAction, "wave");
    assert.equal(sent.manifest.voiceoverTracks[0].characterExpression, "surprised");
    assert.match(sent.manifest.voiceoverTracks[0].audioUrl, /\/media\/audio\//);
    assert.equal(sent.manifest.voiceoverTracks[0].imageUrl, undefined);
  } finally { globalThis.fetch = originalFetch; }
});

test("generic character mode supports local music without an existing narration artifact", async () => {
  const kv = fakeKv(); seed(kv);
  const key = `youtube:video-media-manifest:${userId}:${jobId}`;
  const manifest = JSON.parse(kv.values.get(key));
  delete manifest.voiceoverTracks[0].audioArtifactRef;
  kv.values.set(key, JSON.stringify(manifest));
  kv.values.delete(`youtube:video-audio:${userId}:${jobId}:1`);
  const server = fakeServer(); registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).pathname === "/render") {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ jobId, status: "queued" }), { status: 202 });
    }
    throw new Error("Unexpected renderer path");
  };
  try {
    const queued = parse(await server.handlers.get("render_video_preview")({ jobId, renderMode: "generic_character", characterSpec: { name: "Test Character", archetype: "human" } }));
    assert.equal(queued.status, "queued");
    assert.equal(sent.manifest.renderMode, "generic_character");
    assert.equal(sent.manifest.enableAiMotion, false);
    assert.equal(sent.manifest.voiceoverTracks[0].audioUrl, undefined);
  } finally { globalThis.fetch = originalFetch; }
});

test("natural-language scene revision uses the free AI provider and queues a targeted private render",async()=>{
 const kv=fakeKv();seed(kv);
 kv.values.set(`youtube:video-job:${userId}:${jobId}`,JSON.stringify({jobId,userId,stage:"review",revision:1,artifacts:{}}));
 const manifestKey=`youtube:video-media-manifest:${userId}:${jobId}`,manifest=JSON.parse(kv.values.get(manifestKey));
 manifest.renderMode="multi_character";
 manifest.voiceoverTracks[0].sceneSpec={characters:[{id:"hero",character:{id:"hero",name:"Mira",archetype:"human"},action:"idle",expression:"neutral"}]};
 kv.values.set(manifestKey,JSON.stringify(manifest));
 const server=fakeServer();
 registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv,AI_FREE_API_URL:"https://free-ai.example.test/v1/chat/completions",AI_FREE_API_KEY:"free-key",AI_FREE_MODEL:"free-model"});
 const originalFetch=globalThis.fetch;let aiRequest,renderRequest;
 globalThis.fetch=async(url,init)=>{
  const target=new URL(url);
  if(target.hostname==="free-ai.example.test"){
   aiRequest=JSON.parse(init.body);
   return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({patch:{characterExpression:"surprised"}})}}]}),{status:200,headers:{"content-type":"application/json"}});
  }
  if(target.pathname===`/preview/${jobId}`&&init.method==="POST"){
   renderRequest=JSON.parse(init.body);
   return new Response(JSON.stringify({jobId,status:"rendering"}),{status:202});
  }
  throw new Error("Unexpected revision endpoint: "+target.href);
 };
 try{
  const result=parse(await server.handlers.get("revise_video_scene")({jobId,sceneNumber:1,patch:{},instructions:"Make the character look surprised."}));
  assert.equal(result.status,"rendering");
  assert.equal(result.aiRevision.tier,"free");
  assert.equal(result.aiRevision.paidFallbackAllowed,false);
  assert.equal(result.aiRevision.model,"free-model");
  assert.equal(aiRequest.model,"free-model");
  assert.equal(aiRequest.messages[0].role,"system");
  assert.match(aiRequest.messages[0].content,/Return JSON only/);
  assert.equal(renderRequest.manifest.voiceoverTracks[0].sceneSpec.characters[0].expression,"surprised");
  const revision=JSON.parse(kv.values.get(`youtube:video-revision:${userId}:${jobId}:2`));
  assert.equal(revision.patch.characterExpression,"surprised");
 }finally{globalThis.fetch=originalFetch;}
});

test("scene revisions retain locally synthesized audio through a short-lived worker grant",async()=>{
 const kv=fakeKv();seed(kv);
 const jobKey=`youtube:video-job:${userId}:${jobId}`;
 kv.values.set(jobKey,JSON.stringify({jobId,userId,stage:"review",revision:1,artifacts:{}}));
 const manifestKey=`youtube:video-media-manifest:${userId}:${jobId}`;
 const manifest=JSON.parse(kv.values.get(manifestKey));
 manifest.renderMode="multi_character";
 manifest.voiceoverTracks[0].sceneSpec={characters:[{id:"hero",character:{id:"hero",name:"Mira",archetype:"human"},action:"talk"}]};
 kv.values.set(manifestKey,JSON.stringify(manifest));
 const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
 const originalFetch=globalThis.fetch;let sent;
 globalThis.fetch=async(url,init)=>{
  const target=new URL(url);
  if(target.pathname===`/preview/${jobId}`&&init.method==="POST"){
   sent=JSON.parse(init.body);
   return new Response(JSON.stringify({jobId,status:"rendering"}),{status:202});
  }
  throw new Error("Unexpected path: "+target.pathname);
 };
 try{
  const result=parse(await server.handlers.get("revise_video_scene")({jobId,sceneNumber:1,patch:{}}));
  assert.equal(result.status,"rendering");
  assert.match(sent.manifest.voiceoverTracks[0].audioUrl,/^https:\/\/worker\.example\.test\/media\/audio\//);
  assert.ok([...kv.values.keys()].some(key=>key.startsWith("youtube:audio-download-grant:")));
  assert.equal(JSON.parse(kv.values.get(manifestKey)).voiceoverTracks[0].audioUrl,undefined);
 }finally{globalThis.fetch=originalFetch;}
});

test("scene revisions propagate action, expression, character and background patches into the multi-character scene",async()=>{
 const kv=fakeKv();seed(kv);
 kv.values.set(`youtube:video-job:${userId}:${jobId}`,JSON.stringify({jobId,userId,stage:"review",revision:1,artifacts:{}}));
 const key=`youtube:video-media-manifest:${userId}:${jobId}`,manifest=JSON.parse(kv.values.get(key));
 manifest.renderMode="multi_character";
 manifest.voiceoverTracks[0].sceneSpec={characters:[{id:"hero",character:{id:"hero",name:"Mira",archetype:"human"},action:"idle",expression:"neutral"}],backgroundSpec:{environment:"meadow"}};
 kv.values.set(key,JSON.stringify(manifest));
 const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
 const originalFetch=globalThis.fetch;let sent;
 globalThis.fetch=async(url,init)=>{if(new URL(url).pathname===`/preview/${jobId}`&&init.method==="POST"){sent=JSON.parse(init.body);return new Response(JSON.stringify({jobId,status:"rendering"}),{status:202});}throw new Error("Unexpected renderer path");};
 try{
  const characterSpec={id:"hero",name:"Mira revised",archetype:"human"};
  await server.handlers.get("revise_video_scene")({jobId,sceneNumber:1,patch:{characterAction:"wave",characterExpression:"happy",characterSpec,backgroundSpec:{environment:"forest"},sceneSpec:{cameraSpec:{zoom:1.2}}}});
  const revised=sent.manifest.voiceoverTracks[0].sceneSpec;
  assert.equal(revised.characters[0].action,"wave");
  assert.equal(revised.characters[0].expression,"happy");
  assert.equal(revised.characters[0].character.name,"Mira revised");
  assert.equal(revised.backgroundSpec.environment,"forest");
  assert.equal(revised.cameraSpec.zoom,1.2);
  assert.equal(revised.characters[0].id,"hero");
 }finally{globalThis.fetch=originalFetch;}
});


test("character revisions preserve the selected Blender 3D engine", async () => {
  const kv = fakeKv(); seed(kv);
  kv.values.set(`youtube:video-job:${userId}:${jobId}`, JSON.stringify({ jobId, userId, stage: "review", revision: 1, artifacts: {} }));
  const key = `youtube:video-media-manifest:${userId}:${jobId}`;
  const manifest = JSON.parse(kv.values.get(key));
  manifest.renderMode = "blender_3d";
  manifest.voiceoverTracks[0].characterSpec = { name: "Mitra", archetype: "human" };
  kv.values.set(key, JSON.stringify(manifest));
  const server = fakeServer(); registerVideoRendererTools(server, auth, { ...env, OAUTH_KV: kv });
  const originalFetch = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).pathname === `/preview/${jobId}` && init.method === "POST") {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ jobId, status: "rendering" }), { status: 202 });
    }
    throw new Error("Unexpected renderer path");
  };
  try {
    await server.handlers.get("revise_video_scene")({
      jobId, sceneNumber: 1,
      patch: { characterSpec: { name: "Mitra updated", archetype: "human" }, characterAction: "wave" }
    });
    assert.equal(sent.manifest.renderMode, "blender_3d");
    assert.equal(sent.manifest.voiceoverTracks[0].characterSpec.name, "Mitra updated");
    assert.equal(sent.manifest.voiceoverTracks[0].characterAction, "wave");
  } finally { globalThis.fetch = originalFetch; }
});

test("narration revisions update generated subtitles when no custom SRT was supplied",async()=>{
 const kv=fakeKv();seed(kv);
 kv.values.set(`youtube:video-job:${userId}:${jobId}`,JSON.stringify({jobId,userId,stage:"review",revision:1,artifacts:{}}));
 const key=`youtube:video-media-manifest:${userId}:${jobId}`,manifest=JSON.parse(kv.values.get(key));
 delete manifest.voiceoverTracks[0].audioArtifactRef;
 kv.values.set(key,JSON.stringify(manifest));
 const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async(url,init)=>new URL(url).pathname===`/preview/${jobId}`&&init.method==="POST"?new Response(JSON.stringify({jobId,status:"rendering"}),{status:202}):new Response("unexpected",{status:500});
 try{
  await server.handlers.get("revise_video_scene")({jobId,sceneNumber:1,patch:{narrationText:"नवीन मजकूर"}});
  const updated=JSON.parse(kv.values.get(key));
  assert.match(updated.subtitles.content,/नवीन मजकूर/);
  assert.doesNotMatch(updated.subtitles.content,/नमस्कार/);
 }finally{globalThis.fetch=originalFetch;}
});

test("single-character local TTS is attached as the scene audio artifact",async()=>{
 const kv=fakeKv();seed(kv);
 kv.values.set(`youtube:video-job:${userId}:${jobId}`,JSON.stringify({jobId,userId,stage:"review",artifacts:{}}));
 const manifestKey=`youtube:video-media-manifest:${userId}:${jobId}`,manifest=JSON.parse(kv.values.get(manifestKey));
 manifest.voiceoverTracks[0].sceneSpec={characters:[{id:"hero",character:{id:"hero",name:"Mira",archetype:"human"},dialogue:"नमस्कार"}]};
 kv.values.set(manifestKey,JSON.stringify(manifest));
 const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
 const originalFetch=globalThis.fetch;let ttsBody;
 globalThis.fetch=async(url,init)=>{
  const target=new URL(url);
  if(target.pathname==="/v1/audio/local-speech"){ttsBody=JSON.parse(init.body);return new Response(new Uint8Array([0x49,0x44,0x33,1,2,3]),{status:200,headers:{"content-type":"audio/mpeg","x-audio-mime-type":"audio/mpeg","x-audio-provider":"local-tts"}});}
  throw new Error("Unexpected path: "+target.pathname);
 };
 try{
  const result=parse(await server.handlers.get("synthesize_video_scene_voice")({jobId,sceneNumber:1,characterId:"hero",language:"Marathi",startSeconds:0}));
  assert.equal(result.characterId,"hero");
  assert.equal(ttsBody.text,"नमस्कार");
  const updated=JSON.parse(kv.values.get(manifestKey));
  assert.equal(updated.voiceoverTracks[0].audioArtifactRef,"local-tts-speaker");
  assert.equal(updated.voiceoverTracks[0].audioMimeType,"audio/mpeg");
  assert.ok(kv.values.get(`youtube:video-audio:${userId}:${jobId}:1`));
  assert.ok(kv.values.get(`youtube:video-speaker-audio:${userId}:${jobId}:1:hero`));
 }finally{globalThis.fetch=originalFetch;}
});

test("speaker-specific TTS refuses to reuse scene narration for a silent cast member",async()=>{
 const kv=fakeKv();seed(kv);kv.values.set(`youtube:video-job:${userId}:${jobId}`,JSON.stringify({jobId,userId,stage:"review",artifacts:{}}));
 const manifestKey=`youtube:video-media-manifest:${userId}:${jobId}`;
 const manifest=JSON.parse(kv.values.get(manifestKey));
 manifest.voiceoverTracks[0].sceneSpec={characters:[{id:"hero",character:{id:"hero",name:"Mira",archetype:"human"}}]};
 kv.values.set(manifestKey,JSON.stringify(manifest));
 const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
 const originalFetch=globalThis.fetch;let called=false;
 globalThis.fetch=async()=>{called=true;throw new Error("TTS must not be called without character dialogue");};
 try{
  const result=await server.handlers.get("synthesize_video_scene_voice")({jobId,sceneNumber:1,characterId:"hero"});
  assert.equal(result.isError,true);
  assert.match(result.content[0].text,/has no dialogue in this scene/);
  assert.equal(called,false);
 }finally{globalThis.fetch=originalFetch;}
});


test("MCP exposes renderer and self-hosted Indic TTS readiness checks", async () => {
  const server = fakeServer();
  registerVideoRendererTools(server, auth, env);
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = new URL(url);
    calls.push({ path: target.pathname, authorization: new Headers(init.headers).get("Authorization") });
    if (target.pathname === "/health") {
      return new Response(JSON.stringify({ status: "ok", executionMode: "cloud-run-jobs" }), { status: 200 });
    }
    if (target.pathname === "/v1/tts/health") {
      return new Response(JSON.stringify({ status: "ok", model_ready: true, model: "indic-parler-tts" }), { status: 200 });
    }
    throw new Error("Unexpected health endpoint: " + target.pathname);
  };
  try {
    const renderer = parse(await server.handlers.get("check_renderer_health")({}));
    assert.equal(renderer.ready, true);
    assert.equal(renderer.executionMode, "cloud-run-jobs");
    const tts = parse(await server.handlers.get("check_indic_tts_health")({}));
    assert.equal(tts.ready, true);
    assert.equal(tts.model_ready, true);
    assert.deepEqual(calls.map(call => call.path), ["/health", "/v1/tts/health"]);
    assert.equal(calls[1].authorization, "Bearer renderer-secret");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("soundscape mixer stores a dialogue-backed private mix and disables duplicate procedural music", async () => {
  const kv=fakeKv();seed(kv);
  const jobKeyValue=`youtube:video-job:${userId}:${jobId}`;
  kv.values.set(jobKeyValue,JSON.stringify({jobId,userId,stage:"review",artifacts:{},updatedAt:new Date().toISOString()}));
  const manifestKeyValue=`youtube:video-media-manifest:${userId}:${jobId}`;
  const manifest=JSON.parse(kv.values.get(manifestKeyValue));
  manifest.voiceoverTracks[0].audioMimeType="audio/mpeg";
  kv.values.set(manifestKeyValue,JSON.stringify(manifest));
  const server=fakeServer();registerVideoRendererTools(server,auth,{...env,OAUTH_KV:kv});
  const originalFetch=globalThis.fetch;let sent;
  globalThis.fetch=async(url,init)=>{
    assert.equal(new URL(url).pathname,"/v1/audio/mix");
    sent=JSON.parse(init.body);
    return new Response(new Uint8Array([73,68,51,4]),{status:200,headers:{"x-audio-mime-type":"audio/mpeg"}});
  };
  try{
    const result=parse(await server.handlers.get("mix_video_scene_soundscape")({
      jobId,sceneNumber:1,ducking:true,
      tracks:[{role:"music",audioBase64:"SUQz",mimeType:"audio/mpeg",startSeconds:0,gainDb:-14,fadeInSeconds:1.2,fadeOutSeconds:1.5,durationSeconds:8}]
    }));
    assert.equal(result.status,"saved");
    assert.equal(sent.soundscapeTracks[0].role,"dialogue");
    assert.equal(sent.soundscapeTracks[1].role,"music");
    assert.equal(sent.soundscapeTracks[1].fadeInSeconds,1.2);
    assert.equal(sent.soundscapeTracks[1].fadeOutSeconds,1.5);
    assert.equal(sent.soundscapeTracks[1].durationSeconds,8);
    assert.equal(sent.ducking,true);
    assert.equal(kv.values.get(`youtube:video-soundscape-source:${userId}:${jobId}:1`),"audio");
    const saved=JSON.parse(kv.values.get(manifestKeyValue));
    assert.equal(saved.programmaticAudioMode,"silent");
    assert.deepEqual(saved.voiceoverTracks[0].soundscapeRoles,["music"]);
  }finally{globalThis.fetch=originalFetch;}
});

test("scene revision persists camera paths, arm IK and lead gaze focus controls", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  assert.match(source, /cameraPathCues:z\.array/);
  assert.match(source, /armTargets:z\.array/);
  assert.match(source, /leadGazeTarget:z\.string/);
  assert.match(source, /track\.cameraPathCues=scenePatch\.cameraPathCues/);
  assert.match(source, /track\.armTargets=scenePatch\.armTargets/);
  assert.match(source, /track\.leadGazeTarget=scenePatch\.leadGazeTarget/);
});

test("initial Blender render tool exposes cinematic path, IK and gaze inputs", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  assert.match(source, /cameraPathCues:z\.array/);
  assert.match(source, /armTargets:z\.array/);
  assert.match(source, /cameraCues,cameraPathCues,armTargets,leadGazeTarget/);
});

test("render schema exposes optional bounded arm IK pole coordinates", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  assert.match(source, /poleX:z\.number\(\)\.min\(-5\)\.max\(5\)\.optional\(\)/);
  assert.match(source, /poleZ:z\.number\(\)\.min\(0\)\.max\(6\)\.optional\(\)/);
});

test("render schema and Blender validator accept up to twelve camera path cues", async () => {
  const schema = await (await import("node:fs/promises")).readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  const renderer = await (await import("node:fs/promises")).readFile(new URL("../renderer/blender-render.mjs", import.meta.url), "utf8");
  assert.ok(schema.includes(")).max(12).optional(),armTargets"));
  assert.ok(schema.includes("})).max(12).optional(),\n  armTargets"));
  assert.ok(renderer.includes("cameraPathCues.length > 12"));
});


test("renderer validates bounded leg IK targets and forwards them to Blender", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../renderer/blender-render.mjs",import.meta.url),"utf8");
 assert.match(source,/Blender leg IK target is invalid/);
 assert.match(source,/legTargets, handCues/);
});


test("video renderer forwards leg IK cues into each Blender scene track", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../src/youtube-video-renderer-tools.ts",import.meta.url),"utf8");
 assert.match(source,/legTargets: legTargets \?\? track\.legTargets/);
 assert.match(source,/cameraPathCues[\s\S]*?armTargets[\s\S]*?legTargets[\s\S]*?leadGazeTarget/);
});


test("initial Blender render tool accepts full bounded cinematic render FX options", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  const renderSchema = source.slice(source.indexOf("renderFx:z.object", 6000));
  for (const field of ["hdriPath:", "hdriRotation:", "softShadowScale:", "materialDetail:", "renderQuality:", "ambientOcclusion:", "particles:", "volumetricAnisotropy:", "volumetricEmission:"]) {
    assert.ok(renderSchema.includes(field), "initial render schema is missing " + field);
  }
  assert.match(renderSchema, /look:z\.enum\(\["AgX - Medium High Contrast"/);
});

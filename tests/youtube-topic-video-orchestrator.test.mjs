import test from "node:test";
import assert from "node:assert/strict";
import { registerTopicVideoOrchestrator } from "../src/youtube-topic-video-orchestrator.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}
const plan = {
  character: { name: "Mira", archetype: "human", style: "paper cut", palette: { body: "#d9a06c", clothing: "#d85b48" }, appearance: { hairStyle: "long" }, parts: Array.from({ length: 12 }, (_, index) => ({ id: "reference-part-" + (index + 1), shape: "circle", cx: 900 + index, cy: 500 + index, r: 20 })) },
  scenes: [
    { sceneNumber: 1, durationSeconds: 10, narration: "The child waves.", onScreenText: "A new day", characterAction: "wave", characterExpression: "happy", cast: [{ characterId: "main", dialogue: "The child waves.", dialogueStartSeconds: 1 }] },
    { sceneNumber: 2, durationSeconds: 10, narration: "The child walks.", onScreenText: "A new journey", characterAction: "walk", characterExpression: "thinking", cast: [{ characterId: "main", dialogue: "The child walks.", dialogueStartSeconds: 1 }] },
    { sceneNumber: 3, durationSeconds: 10, narration: "The child jumps.", onScreenText: "A happy ending", characterAction: "jump", characterExpression: "surprised", cast: [{ characterId: "main", dialogue: "The child jumps.", dialogueStartSeconds: 1 }] },
  ],
};
function aiResponse() {
  return Response.json({ choices: [{ message: { content: JSON.stringify(plan) } }] });
}

test("Studio preserves a supplied script, uses a reference image, and queues generic code animation without paid media calls", async () => {
  const server = fakeServer(), kv = new Map();
  const env = {
    OAUTH_KV: { async get(key) { return kv.get(key) ?? null; }, async put(key, value) { kv.set(key, value); } },
    RENDERER_API_URL: "https://renderer.example", RENDERER_API_KEY: "renderer-key", MEDIA_BASE_URL: "https://worker.example",
    AI_FREE_API_URL: "https://ai.example/v1/chat/completions", AI_FREE_API_KEY: "free-key", AI_FREE_MODEL: "vision-free",
    AI_PAID_API_URL: "https://paid.example/v1/chat/completions", AI_PAID_API_KEY: "paid-key", AI_PAID_MODEL: "paid-model", AI_PAID_FALLBACK_ENABLED: "true",
    IMAGE_API_URL: "https://renderer.example/v1/images/generations", IMAGE_API_KEY: "unused",
    TTS_API_URL: "https://renderer.example/v1/audio/speech", TTS_API_KEY: "unused", TTS_MODEL: "unused",
  };
  registerTopicVideoOrchestrator(server, { userId: "user-1" }, env);
  const originalFetch = globalThis.fetch;
  const calls = { render: 0, freeAi: 0, paidAi: 0, mediaProviders: 0, research: 0 };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === "en.wikipedia.org") { calls.research++; assert.match(url.searchParams.get("srsearch") || "", /Mira/); return Response.json({ query: { search: [] } }); }
    if (url.hostname === "ai.example") {
      calls.freeAi++;
      const body = JSON.parse(init.body);
      assert.equal(body.model, "vision-free");
      assert.ok(Array.isArray(body.messages[1].content), "reference image is sent as a multimodal message");
      assert.ok(String(body.messages[1].content[1].image_url.url).startsWith("data:image/png;base64,"));
      return aiResponse();
    }
    if (url.hostname === "paid.example") { calls.paidAi++; return aiResponse(); }
    if (url.hostname === "renderer.example" && url.pathname === "/v1/characters" && init.method === "POST") {
      return Response.json({ id: JSON.parse(init.body).character.id }, { status: 201 });
    }
    if (url.hostname === "renderer.example" && url.pathname === "/render") {
      calls.render++;
      const body = JSON.parse(init.body), manifest = body.manifest;
      assert.equal(manifest.renderMode, "multi_character");
      assert.equal(manifest.programmaticAudioMode, "music_only");
      assert.equal(manifest.voiceoverTracks.length, 3);
      assert.deepEqual(manifest.voiceoverTracks.map(x => x.characterAction), ["wave", "walk", "jump"]);
      assert.deepEqual(manifest.voiceoverTracks.map(x => x.backgroundSpec.environment), ["meadow", "forest", "beach"]);
      assert.ok(manifest.voiceoverTracks.every(x => x.characterSpec.name === "Mira" && x.sceneSpec.characters.length === 1 && x.sceneSpec.characters[0].id === x.characterSpec.id && !x.imageUrl && !x.audioUrl));
    assert.equal(manifest.voiceoverTracks[0].characterSpec.source.referenceId, body.jobId);
      assert.ok(manifest.subtitles.content.includes("The child waves."));
      return Response.json({ jobId: body.jobId, executionMode: "cloud-run-jobs" }, { status: 202 });
    }
    if (url.pathname.includes("/images/") || url.pathname.includes("/audio/")) calls.mediaProviders++;
    throw new Error("Unexpected fetch: " + url);
  };
  try {
    const handler = server.handlers.get("create_topic_video_private_preview");
    const referenceImageDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aWQAAAAASUVORK5CYII=";
    const input = {
      topic: "A child story", script: "The child waves. The child walks. The child jumps.",
      title: "A child story", language: "English", durationMinutes: 0.5, audience: "children",
      aspectRatio: "16:9", tone: "2D illustrated", characterName: "Mira", referenceImageDataUrl,
      research: true, idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };
    const result = await handler(input);
    assert.equal(result.isError, undefined, result.content?.[0]?.text || "orchestrator returned an error");
    const payload = JSON.parse(result.content[0].text);
    assert.equal(payload.status, "queued");
    assert.equal(payload.sceneCount, 3);
    assert.equal(payload.totalDurationSeconds, 30);
    const generatedCharacterId=payload.scenePlan.scenes[0].sceneCast[0].id;
    assert.match(generatedCharacterId,/^character-[0-9a-f-]{36}-1$/);
    assert.ok(payload.scenePlan.scenes.every(scene=>scene.sceneCast[0].id===generatedCharacterId));
    assert.ok(payload.scenePlan.scenes.every(scene=>scene.sceneCast[0].dialogueStartSeconds===1));
    assert.equal(payload.visualEngine, "generic-code-character-rig");
    assert.equal(payload.referenceImageUsed, true);
    assert.equal(payload.paidMediaProvidersCalled, false);
    assert.equal(calls.render, 1);
    assert.equal(calls.freeAi, 1);
    assert.equal(calls.paidAi, 0);
    assert.equal(calls.mediaProviders, 0);
    assert.equal(calls.research, 1);
    const job = JSON.parse(kv.get("youtube:video-job:user-1:" + payload.jobId));
    assert.equal(job.stage, "render");
    assert.ok(job.artifacts.videoPreview);
    const manifest = JSON.parse(kv.get("youtube:video-media-manifest:user-1:" + payload.jobId));
    assert.equal(manifest.renderMode, "multi_character");
    assert.equal(manifest.voiceoverTracks.reduce((sum, scene) => sum + scene.durationSeconds, 0), 30);
    assert.equal(kv.get("youtube:video-reference-image:user-1:" + payload.jobId), referenceImageDataUrl);
    const repeated = await handler(input);
    const repeatedPayload = JSON.parse(repeated.content[0].text);
    assert.equal(repeatedPayload.status, "already_started");
    assert.equal(repeatedPayload.jobId, payload.jobId);
    assert.equal(calls.render, 1);
    assert.equal(calls.freeAi, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("provider-free animation rejects durations beyond the 90-second renderer limit before making AI calls", async () => {
  const server = fakeServer();
  registerTopicVideoOrchestrator(server, { userId: "user-1" }, {
    OAUTH_KV: { async get() { return null; }, async put() {} },
    RENDERER_API_URL: "https://renderer.example", RENDERER_API_KEY: "renderer-key", MEDIA_BASE_URL: "https://worker.example",
  });
  const result = await server.handlers.get("create_topic_video_private_preview")({
    topic: "A story", title: "A story", language: "Marathi", durationMinutes: 2, audience: "children", aspectRatio: "16:9", tone: "2D",
  });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /9 to 90 seconds/);
});

test("a new reference image reconstructs a saved character while preserving its library ID",async()=>{
 const server=fakeServer(),kv=new Map();
 const env={
  OAUTH_KV:{async get(key){return kv.get(key)??null;},async put(key,value){kv.set(key,value);}},
  RENDERER_API_URL:"https://renderer.example",RENDERER_API_KEY:"renderer-key",
  AI_FREE_API_URL:"https://ai.example/v1/chat/completions",AI_FREE_API_KEY:"free-key",AI_FREE_MODEL:"vision-free",
 };
 registerTopicVideoOrchestrator(server,{userId:"user-1"},env);
 const originalFetch=globalThis.fetch;let savedPayload,renderManifest;
 const referenceImageDataUrl="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aWQAAAAASUVORK5CYII=";
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));
  if(url.hostname==="renderer.example"&&url.pathname==="/v1/characters/saved-hero")return Response.json({character:{id:"saved-hero",name:"Saved Mira",archetype:"human",palette:{body:"#d9a06c",clothing:"#4e79a7"},appearance:{hairStyle:"long"}}});
  if(url.hostname==="ai.example"){
   const body=JSON.parse(init.body),prompt=JSON.parse(body.messages[1].content[0].text);
   assert.equal(prompt.existingCharacter.id,"saved-hero");
   assert.ok(body.messages[1].content.some(part=>part.image_url?.url===referenceImageDataUrl));
   const generated=structuredClone(plan);generated.character.id="new-plan-main";
   generated.scenes=generated.scenes.map(scene=>({...scene,cast:[{characterId:"new-plan-main"}]}));
   return Response.json({choices:[{message:{content:JSON.stringify(generated)}}]});
  }
  if(url.hostname==="renderer.example"&&url.pathname==="/v1/characters"&&init.method==="POST"){savedPayload=JSON.parse(init.body);return Response.json({id:"saved-hero"},{status:201});}
  if(url.hostname==="renderer.example"&&url.pathname==="/render"){renderManifest=JSON.parse(init.body).manifest;return Response.json({jobId:renderManifest.jobId,executionMode:"cloud-run-jobs"},{status:202});}
  throw new Error("Unexpected fetch: "+url);
 };
 try{
  const result=await server.handlers.get("create_topic_video_private_preview")({topic:"A child story",title:"A child story",language:"English",durationMinutes:.5,audience:"children",aspectRatio:"16:9",tone:"2D illustrated",savedCharacterId:"saved-hero",referenceImageDataUrl,research:false});
  assert.equal(result.isError,undefined,result.content?.[0]?.text||"orchestrator returned an error");
  assert.equal(savedPayload.character.id,"saved-hero");
  assert.equal(savedPayload.character.parts.length,12);
  assert.equal(savedPayload.referenceImageDataUrl,referenceImageDataUrl);
  assert.ok(savedPayload.metadata.referenceAssetId);
  assert.ok(renderManifest.voiceoverTracks.every(track=>track.sceneSpec.characters[0].id==="saved-hero"));
 }finally{globalThis.fetch=originalFetch;}
});

test("Studio reuses a saved character ID and its existing vector appearance",async()=>{
 const server=fakeServer(),kv=new Map();
 const env={
  OAUTH_KV:{async get(key){return kv.get(key)??null;},async put(key,value){kv.set(key,value);}},
  RENDERER_API_URL:"https://renderer.example",RENDERER_API_KEY:"renderer-key",
  AI_FREE_API_URL:"https://ai.example/v1/chat/completions",AI_FREE_API_KEY:"free-key",AI_FREE_MODEL:"vision-free",
 };
 registerTopicVideoOrchestrator(server,{userId:"user-1"},env);
 const originalFetch=globalThis.fetch;let renderManifest,savedPayload;
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));
  if(url.hostname==="renderer.example"&&url.pathname==="/v1/characters/saved-hero"){
   assert.equal(url.searchParams.get("owner"),"user-1");
   return Response.json({character:{id:"saved-hero",name:"Saved Mira",archetype:"human",palette:{body:"#d9a06c",clothing:"#4e79a7"},appearance:{hairStyle:"long"}}});
  }
  if(url.hostname==="ai.example"){
   const body=JSON.parse(init.body),prompt=JSON.parse(body.messages[1].content);
   assert.equal(prompt.existingCharacter.id,"saved-hero");
   assert.equal(prompt.characterDirection,"Saved Mira");
   const generatedPlan=structuredClone(plan);
   generatedPlan.character.id="generated-main";
   generatedPlan.scenes=generatedPlan.scenes.map(scene=>({...scene,cast:[{characterId:"generated-main"}]}));
   return Response.json({choices:[{message:{content:JSON.stringify(generatedPlan)}}]});
  }
  if(url.hostname==="renderer.example"&&url.pathname==="/v1/characters"&&init.method==="POST"){
   savedPayload=JSON.parse(init.body);
   return Response.json({id:"saved-hero"},{status:201});
  }
  if(url.hostname==="renderer.example"&&url.pathname==="/render"){
   renderManifest=JSON.parse(init.body).manifest;
   return Response.json({jobId:renderManifest.jobId,executionMode:"cloud-run-jobs"},{status:202});
  }
  throw new Error("Unexpected fetch: "+url);
 };
 try{
  const result=await server.handlers.get("create_topic_video_private_preview")({
   topic:"A child story",title:"A child story",language:"English",durationMinutes:.5,audience:"children",aspectRatio:"16:9",tone:"2D illustrated",savedCharacterId:"saved-hero",research:false
  });
  assert.equal(result.isError,undefined,result.content?.[0]?.text||"orchestrator returned an error");
  assert.equal(savedPayload.character.id,"saved-hero");
  assert.equal(renderManifest.renderMode,"multi_character");
  assert.ok(renderManifest.voiceoverTracks.every(track=>track.sceneSpec.characters[0].id==="saved-hero"));
  assert.ok(renderManifest.voiceoverTracks.every(track=>track.sceneSpec.characters[0].character.id==="saved-hero"));
  assert.ok(renderManifest.voiceoverTracks.every(track=>track.sceneSpec.characters[0].character.name==="Saved Mira"));
 }finally{globalThis.fetch=originalFetch;}
});


test("Studio routes a single-character brief to the Blender 3D CPU renderer", async () => {
  const server = fakeServer(), kv = new Map();
  const env = {
    OAUTH_KV: { async get(key) { return kv.get(key) ?? null; }, async put(key, value) { kv.set(key, value); } },
    RENDERER_API_URL: "https://renderer.example", RENDERER_API_KEY: "renderer-key", MEDIA_BASE_URL: "https://worker.example",
    AI_FREE_API_URL: "https://ai.example/v1/chat/completions", AI_FREE_API_KEY: "free-key", AI_FREE_MODEL: "vision-free",
    AI_PAID_FALLBACK_ENABLED: "false"
  };
  registerTopicVideoOrchestrator(server, { userId: "user-3" }, env);
  const originalFetch = globalThis.fetch;
  let sentManifest;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === "renderer.example" && url.pathname === "/health") return Response.json({ status: "ok", capabilities: { blender3d: true } });
    if (url.hostname === "ai.example") return aiResponse();
    if (url.hostname === "renderer.example" && url.pathname === "/v1/characters" && init.method === "POST") {
      const body = JSON.parse(init.body);
      return Response.json({ id: body.character.id }, { status: 201 });
    }
    if (url.hostname === "renderer.example" && url.pathname === "/render") {
      sentManifest = JSON.parse(init.body).manifest;
      return Response.json({ jobId: sentManifest.jobId, executionMode: "cloud-run-jobs" }, { status: 202 });
    }
    throw new Error("Unexpected fetch: " + url);
  };
  try {
    const result = await server.handlers.get("create_topic_video_private_preview")({
      topic: "A child explores a magical forest",
      script: "The child waves. The child walks. The child jumps.",
      title: "Forest Adventure", language: "English", durationMinutes: 0.5,
      audience: "General audience", research: false, characterEngine: "blender_3d"
    });
    assert.equal(result.isError, undefined, result.content?.[0]?.text || "");
    assert.equal(sentManifest.renderMode, "blender_3d");
    assert.equal(sentManifest.renderer.engine, "blender-cycles-cpu+ffmpeg");
    assert.ok(sentManifest.voiceoverTracks.every(track => track.characterSpec?.name));
    assert.equal(sentManifest.programmaticAudioMode, "music_only");
  } finally { globalThis.fetch = originalFetch; }
});

test("Studio blocks Blender 3D requests until the deployed renderer advertises the capability", async () => {
  const server = fakeServer(), kv = new Map();
  const env = {
    OAUTH_KV: { async get(key) { return kv.get(key) ?? null; }, async put(key, value) { kv.set(key, value); } },
    RENDERER_API_URL: "https://renderer.example", RENDERER_API_KEY: "renderer-key", MEDIA_BASE_URL: "https://worker.example",
    AI_FREE_API_URL: "https://ai.example/v1/chat/completions", AI_FREE_API_KEY: "free-key", AI_FREE_MODEL: "vision-free"
  };
  registerTopicVideoOrchestrator(server, { userId: "user-4" }, env);
  const originalFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async input => {
    calls++;
    assert.equal(new URL(String(input)).pathname, "/health");
    return Response.json({ status: "ok", capabilities: { blender3d: false } });
  };
  try {
    const result = await server.handlers.get("create_topic_video_private_preview")({
      topic: "A child explores a magical forest",
      script: "The child waves. The child walks. The child jumps.",
      title: "Forest Adventure", language: "English", durationMinutes: 0.5,
      audience: "General audience", research: false, characterEngine: "blender_3d"
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Blender 3D renderer is not deployed yet/);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("Blender 3D orchestration maps up to four recurring cast members into independent rig inputs", async () => {
  const server=fakeServer(),kv=new Map();
  const env={
    OAUTH_KV:{async get(key){return kv.get(key)??null;},async put(key,value){kv.set(key,value);}},
    RENDERER_API_URL:"https://renderer.example",RENDERER_API_KEY:"renderer-key",
    AI_FREE_API_URL:"https://ai.example/v1/chat/completions",AI_FREE_API_KEY:"free-key",AI_FREE_MODEL:"vision-free"
  };
  registerTopicVideoOrchestrator(server,{userId:"user-1"},env);
  const originalFetch=globalThis.fetch;let renderManifest;
  const multiPlan={
    character:{...plan.character,id:"main",name:"Mira"},
    characters:[{...plan.character,id:"friend",name:"Aarav",palette:{body:"#c88f65",hair:"#171717",clothing:"#258a8a",accent:"#f4c95d"}}],
    scenes:[
      {sceneNumber:1,durationSeconds:10,narration:"Mira and Aarav meet.",onScreenText:"Friends",characterAction:"wave",characterExpression:"happy",cast:[
        {characterId:"main",action:"wave",expression:"happy",positionX:650,dialogue:"Hello Aarav.",dialogueStartSeconds:1,actionCues:[{action:"wave",startSeconds:0,endSeconds:2}]},
        {characterId:"friend",action:"walk",expression:"surprised",positionX:1350,dialogue:"Hello Mira.",dialogueStartSeconds:3,actionCues:[{action:"walk",startSeconds:0,endSeconds:2}],expressionCues:[{expression:"surprised",startSeconds:1,endSeconds:3}]}
      ],interactions:[{actorId:"main",targetId:"friend",type:"handoff",startSeconds:4,endSeconds:6}]},
      {sceneNumber:2,durationSeconds:10,narration:"They walk together.",onScreenText:"Together",characterAction:"walk",characterExpression:"happy",cast:[{characterId:"main"},{characterId:"friend"}]},
      {sceneNumber:3,durationSeconds:10,narration:"They celebrate.",onScreenText:"Celebration",characterAction:"dance",characterExpression:"happy",cast:[{characterId:"main"},{characterId:"friend"}]}
    ]
  };
  globalThis.fetch=async(input,init={})=>{
    const url=new URL(String(input));
    if(url.hostname==="renderer.example"&&url.pathname==="/health")return Response.json({capabilities:{blender3d:true}});
    if(url.hostname==="ai.example")return Response.json({choices:[{message:{content:JSON.stringify(multiPlan)}}]});
    if(url.hostname==="renderer.example"&&url.pathname==="/v1/characters"&&init.method==="POST")return Response.json({id:JSON.parse(init.body).character.id},{status:201});
    if(url.hostname==="renderer.example"&&url.pathname==="/render"){
      renderManifest=JSON.parse(init.body).manifest;
      return Response.json({jobId:renderManifest.jobId,executionMode:"cloud-run-jobs"},{status:202});
    }
    throw new Error("Unexpected fetch: "+url);
  };
  try{
    const result=await server.handlers.get("create_topic_video_private_preview")({
      topic:"A friendship story",title:"Mira and Aarav",language:"English",durationMinutes:0.5,audience:"children",aspectRatio:"16:9",tone:"cinematic 3D",research:false,characterEngine:"blender_3d"
    });
    assert.equal(result.isError,undefined,result.content?.[0]?.text||"Blender orchestrator returned an error");
    assert.equal(renderManifest.renderMode,"blender_3d");
    assert.equal(renderManifest.voiceoverTracks.length,3);
    const first=renderManifest.voiceoverTracks[0];
    assert.equal(first.characterSpec.name,"Mira");
    assert.equal(first.actors.length,1);
    assert.equal(first.actors[0].id,"character-"+renderManifest.jobId+"-2");
    assert.ok(first.actors[0].positionX>0);
    assert.equal(first.actors[0].palette.clothing,"#258a8a");
    assert.equal(first.actors[0].expressionCues[0].expression,"surprised");
    assert.equal(first.propInteractions.length,2);
    assert.equal(first.propInteractions[0].state,"grip");
    assert.equal(first.propInteractions[1].state,"transfer");
    assert.equal(first.propInteractions[0].actorId,first.sceneSpec.characters[0].id);
    assert.equal(first.propInteractions[1].actorId,first.sceneSpec.characters[1].id);
    assert.equal(first.sceneSpec.characters.length,2);
    assert.equal(first.motionCues[0].action,"wave");
  }finally{globalThis.fetch=originalFetch;}
});

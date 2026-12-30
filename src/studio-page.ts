const STUDIO_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#111318">
<title>Klassyfic Studio</title>
<style>
:root{color-scheme:dark;--bg:#111318;--panel:#191d25;--line:#2a303b;--muted:#9ca6b5;--text:#f5f7fb;--accent:#f4a340;--accent2:#f8c477}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 80% -20%,#49331f 0,transparent 38%),var(--bg);color:var(--text);font:15px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,sans-serif}
.wrap{max-width:1120px;margin:auto;padding:28px 22px 60px}.top{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:34px}.brand{display:flex;align-items:center;gap:12px;font-weight:750;letter-spacing:.2px}.mark{display:grid;place-items:center;width:40px;height:40px;border-radius:13px;background:linear-gradient(145deg,#ffc46f,#e47b25);color:#20160d;font-weight:900;font-size:20px}.status{font-size:12px;color:#d7bd9b;border:1px solid #57432e;padding:7px 11px;border-radius:99px}
h1{font-size:clamp(30px,5vw,48px);line-height:1.08;letter-spacing:-1.6px;margin:0 0 12px}.intro{color:var(--muted);max-width:680px;margin:0 0 30px}.layout{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(280px,.9fr);gap:20px}.panel{background:linear-gradient(180deg,#1c212b,#171b22);border:1px solid var(--line);border-radius:20px;padding:22px;box-shadow:0 16px 50px #0003}.panel h2{font-size:18px;margin:0 0 18px}.field{margin-bottom:17px}.field label,.group-label{display:block;font-size:13px;font-weight:650;margin-bottom:7px;color:#e8ebf1}input,textarea,select{width:100%;border:1px solid #343c49;border-radius:11px;background:#11151c;color:var(--text);padding:12px 13px;font:inherit;outline:none}input:focus,textarea:focus,select:focus{border-color:var(--accent);box-shadow:0 0 0 3px #f4a34020}textarea{min-height:100px;resize:vertical}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.choices{display:flex;flex-wrap:wrap;gap:8px}.choice{position:relative}.choice input{position:absolute;opacity:0;pointer-events:none}.choice span{display:inline-flex;border:1px solid #343c49;border-radius:10px;padding:9px 12px;color:#c6ccd6;cursor:pointer}.choice input:checked+span{border-color:var(--accent);background:#f4a34018;color:#ffd39a}.hint{font-size:12px;color:var(--muted);margin-top:7px}.primary{width:100%;border:0;border-radius:12px;background:linear-gradient(100deg,#f5b65e,#ee8b35);color:#24170a;font-weight:800;font-size:15px;padding:14px 18px;cursor:pointer;margin-top:4px}.primary:hover{filter:brightness(1.06)}.preview{min-height:260px;border:1px dashed #454d5a;border-radius:15px;padding:18px;background:linear-gradient(145deg,#202630,#171b22);display:flex;flex-direction:column;justify-content:center}.preview-icon{font-size:42px;margin-bottom:12px}.preview h3{margin:0 0 7px;font-size:20px}.preview p{margin:0;color:var(--muted)}.summary{display:none;margin-top:14px;padding:14px;border-radius:12px;background:#11151c;border:1px solid var(--line);white-space:pre-wrap;color:#e5e9ef;font-size:13px}.notice{margin-top:17px;border-left:3px solid var(--accent);padding:10px 12px;background:#f4a3400d;color:#d8c6ae;font-size:12px;border-radius:0 9px 9px 0}.steps{display:grid;gap:12px;margin-top:18px}.step{display:flex;gap:11px;align-items:flex-start;color:#d8dde6;font-size:13px}.num{flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:8px;background:#2a303b;color:var(--accent2);font-weight:800}.foot{margin-top:24px;color:#788392;font-size:12px;text-align:center}
@media(max-width:760px){.wrap{padding:18px 14px 40px}.layout{grid-template-columns:1fr}.top{margin-bottom:27px}.panel{padding:17px}.two{grid-template-columns:1fr 1fr}}@media(max-width:390px){.two{grid-template-columns:1fr}.status{font-size:10px}}
</style>
</head>
<body><main class="wrap">
<header class="top"><div class="brand"><div class="mark">K</div><span>Klassyfic Studio</span></div><div class="status">Studio beta · Private preview</div></header>
<h1>Turn your story into an animation.</h1>
<p class="intro">Write your script, add optional reference images, and create a private animated video without leaving Klassyfic Studio.</p>
<section class="panel" style="margin-bottom:20px"><h2>Connect your YouTube account</h2><p class="hint" id="auth-status" role="status">Not connected. Sign in securely with Google to continue.</p><button class="primary" id="connect-google" type="button">Connect Google / YouTube</button><p class="hint">OAuth 2.1 Authorization Code + PKCE. The access token stays in page memory and is not saved to browser storage. Reloading this page requires reconnecting.</p></section>
<div class="layout">
<section class="panel"><h2>1. Create your video brief</h2>
<form id="brief-form">
<div class="field"><label for="topic">Your complete script / instructions</label><textarea id="topic" required maxlength="20000" style="min-height:220px" placeholder="इथे पूर्ण script लिहा. Characters, dialogue, scenes, actions, setting आणि video बद्दलच्या सूचना द्या..."></textarea><p class="hint">Your script is the source of truth. The storyboard must preserve its narration.</p></div>
<div class="field"><label for="style">Visual style</label><select id="style">
<option value="2D Illustrated" selected>2D Illustrated · supported base renderer</option>
<option value="Paper Cut">Paper Cut · experimental art direction</option>
<option value="Shadow Puppet">Shadow Puppet · experimental art direction</option>
<option value="Storybook Illustration">Storybook Illustration · experimental art direction</option>
<option value="Watercolor">Watercolor · experimental art direction</option>
<option value="Traditional Indian Art">Traditional Indian Art · experimental art direction</option>
<option value="2D Cartoon">2D Cartoon · experimental art direction</option>
<option value="Anime">Anime · experimental art direction</option>
<option value="3D Animation">3D Animation · Blender 3D mode</option>
<option value="Claymation">Claymation · experimental art direction</option>
<option value="Motion Graphics">Motion Graphics · experimental art direction</option>
<option value="Pixel Art">Pixel Art · experimental art direction</option>
<option value="Realistic / Cinematic">Realistic / Cinematic · art direction only</option>
</select><p class="hint">Select Blender 3D under Character renderer to activate the actual 3D CPU renderer. Blender scenes support one lead character plus up to three independently animated cast characters; other visual styles guide storyboard art direction.</p></div>
<div class="two">
<div class="field"><label for="language">Language</label><select id="language"><option value="Marathi">मराठी</option><option value="Hindi">हिन्दी</option><option value="English">English</option></select></div>
<div class="field"><label for="duration">Duration</label><select id="duration"><option value="15 seconds">15 seconds</option><option value="30 seconds">30 seconds</option><option value="1 minute">1 minute</option><option value="3 minutes" disabled>3 minutes · coming soon</option></select></div>
<div class="field"><label for="ratio">Video format</label><select id="ratio"><option value="16:9">YouTube · 16:9</option><option value="9:16">Reels / Shorts · 9:16</option><option value="1:1">Square · 1:1</option></select></div>
<div class="field"><label for="voice">Audio</label><select id="voice"><option value="instrumental">Local instrumental only</option><option value="self-hosted">Local / Edge speech + lip-sync where dialogue is identified</option></select></div>
<div class="field"><label for="tts-provider">Speech provider</label><select id="tts-provider"><option value="indic-parler" selected>Indic Parler · asynchronous self-hosted</option><option value="edge-tts">Microsoft Edge TTS · online neural voices</option><option value="mithi">Mithi v2 Flash · self-hosted experimental</option></select><p class="hint">Edge TTS is an unofficial online service integration (not offline or SLA-backed). Indic Parler is self-hosted and queued; Mithi is a separate self-hosted experimental provider.</p></div>
<div class="field"><label for="edge-tts-voice">Edge TTS voice</label><select id="edge-tts-voice"><option value="mr-IN-AarohiNeural">Marathi · Aarohi (female)</option><option value="mr-IN-ManoharNeural">Marathi · Manohar (male)</option><option value="hi-IN-SwaraNeural">Hindi · Swara (female)</option><option value="hi-IN-MadhurNeural">Hindi · Madhur (male)</option><option value="en-IN-NeerjaNeural">Indian English · Neerja (female)</option><option value="en-IN-PrabhatNeural">Indian English · Prabhat (male)</option></select><p class="hint">Used only when Edge TTS is selected; choose a voice matching the selected video language.</p></div>
<div class="field"><label for="voice-style">Voice style</label><select id="voice-style"><option value="default">Natural / default</option><option value="warm">Warm</option><option value="formal">Formal</option></select></div>
<div class="field"><label for="mithi-voice">Mithi voice</label><select id="mithi-voice"><option value="satvik" selected>Satvik</option><option value="anirban">Anirban</option><option value="nakul">Nakul</option><option value="vasant">Vasant</option><option value="siddhant">Siddhant</option><option value="charvi">Charvi</option><option value="ahana">Ahana</option><option value="vaidehi">Vaidehi</option><option value="malini">Malini</option><option value="jahnavi">Jahnavi</option></select><p class="hint">Used only with Mithi v2 Flash. Indic Parler uses its configured language/style voice.</p></div>
</div>
<div class="two">
<div class="field"><label for="resolution">Output resolution</label><select id="resolution"><option value="1080p" selected>Full HD · 1080p</option><option value="720p">HD · 720p</option></select></div>
<div class="field"><label for="fps">Frame rate</label><select id="fps"><option value="30" selected>30 FPS</option><option value="24">24 FPS · cinematic</option></select></div>
<div class="field"><label for="characterEngine">Character renderer</label><select id="characterEngine"><option value="vector_2d" selected>2D vector character · faster</option><option value="blender_3d">Blender 3D · CPU Cycles</option></select><p class="hint">Blender mode creates an articulated stylized 3D character with fingers, facial features, lighting and action. Requires the Blender-enabled Cloud Run renderer image to be deployed. Supports one lead character plus up to three independently animated cast characters per scene.</p></div>
<div class="field"><label for="renderRuntime">Scene composition engine</label><select id="renderRuntime"><option value="hyperframes" selected>HyperFrames timeline + FFmpeg</option><option value="ffmpeg">FFmpeg timeline</option></select></div>
<div class="field"><label for="camera">Camera movement</label><select id="camera"><option value="automatic" selected>Automatic</option><option value="static">Static</option><option value="slow-pan">Slow pan</option><option value="push-in">Push-in / close-up</option><option value="tracking">Tracking</option></select></div>
<div class="field"><label for="transitions">Scene transitions</label><select id="transitions"><option value="automatic" selected>Automatic</option><option value="cut">Hard cut</option><option value="fade">Fade</option><option value="dissolve">Dissolve</option></select></div>
<div class="field"><label for="motion">Motion intensity</label><select id="motion"><option value="natural" selected>Natural</option><option value="subtle">Subtle</option><option value="dynamic">Dynamic</option></select></div>
<div class="field"><label for="subtitles">Subtitles</label><select id="subtitles"><option value="on" selected>On</option><option value="off">Off</option></select></div>
<div class="field"><label for="music">Background music</label><select id="music"><option value="local-instrumental" selected>Local instrumental</option><option value="none">None</option></select></div>
</div>
<p class="hint">720p/1080p and 24/30 FPS are applied by the renderer. Camera presets map to framing. Motion intensity and experimental visual styles guide storyboard planning only. HyperFrames uses FFmpeg for non-cut transitions.</p>
<div class="field"><label for="creative-instructions">Additional creative instructions (optional)</label><textarea id="creative-instructions" maxlength="5000" placeholder="उदा. warm lighting, close-up expressions, slow camera movement, character consistency..."></textarea></div><div class="field"><label for="saved-character">Reuse a saved character</label><select id="saved-character"><option value="">Create a new character</option></select><p class="hint" id="character-library-status">Connect Google / YouTube to load your private character library.</p></div>
<div class="field"><label for="character">New character description (optional)</label><input id="character" maxlength="500" placeholder="उदा. लाल कपडे, काळे केस, मोठे डोळे असलेली लहान मुलगी"></div><div class="field"><label for="reference-image">Reference image (optional)</label><input id="reference-image" type="file" accept="image/png,image/jpeg,image/webp"><p class="hint">PNG, JPEG or WebP · maximum 5 MiB. The image is sent to your configured AI endpoint for visual analysis and stored privately with this job.</p></div>
<button class="primary" type="submit">Preview video brief</button>
</form>
<div class="notice">Storyboard planning uses your configured AI endpoint. Character frames and instrumental audio are code-rendered locally. Optional speech uses your private self-hosted Indic TTS service; per-character lip-sync is added when the script can be aligned to identified speaker dialogue. Paid media-provider fallback is disabled.</div>
</section>
<aside class="panel"><h2>2. Your production brief</h2><div class="preview"><div class="preview-icon">🎬</div><h3 id="preview-title">Your story starts here</h3><p id="preview-copy">Fill in the brief and tap “Preview video brief” to see your selected settings.</p></div><pre class="summary" id="summary" aria-live="polite"></pre>
<div id="scene-editor" style="display:none;margin-top:16px;padding:14px;border:1px solid var(--line);border-radius:12px">
<h3 style="margin:0 0 6px">Storyboard editor</h3><p class="hint">Edit a scene's narration, caption, action, expression and duration. Save queues a new private render revision.</p><div id="scene-list"></div>
</div>
<div id="job-controls" style="display:none;margin-top:14px">
<button class="primary" id="create-job" type="button">Generate private animated video</button>
<p class="hint" id="job-status" role="status" aria-live="polite">Preview your brief first. Code-based rendering starts without paid media-provider calls.</p>
<button class="primary" id="refresh-job" type="button" style="display:none">Refresh render status</button><button class="primary" id="resume-voice" type="button" style="display:none">Resume voice processing</button>
<video id="video-preview" controls playsinline style="display:none;width:100%;margin-top:14px;border-radius:12px;background:#000"></video><a id="download-preview" href="#" download style="display:none;color:#ffd39a;margin-top:10px">Download private MP4</a>
</div>
<div class="steps"><div class="step"><span class="num">1</span><span>Review your story and creative settings.</span></div><div class="step"><span class="num">2</span><span>Plan scenes, create a reusable character rig, render frame-by-frame movement, and optionally synthesize self-hosted speech with speaker lip-sync.</span></div><div class="step"><span class="num">3</span><span>Refresh render status, watch the private MP4, and download it for review.</span></div></div>
<div class="notice">No public YouTube publishing. The generated MP4 stays a private preview.</div>
</aside>
</div><div class="foot">Klassyfic Studio · Early interface preview</div>
</main>
<script>
let studioAccessToken=null;
const authStatus=document.getElementById('auth-status');
const connectButton=document.getElementById('connect-google');
function base64Url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
async function sha256Base64Url(value){return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));}
function randomVerifier(){const bytes=crypto.getRandomValues(new Uint8Array(32));return base64Url(bytes);}
async function finishStudioOAuth(){
 const params=new URLSearchParams(location.search);
 if(params.has('error')){authStatus.textContent='Google sign-in was cancelled or denied.';history.replaceState({},document.title,location.pathname);return;}
 const code=params.get('code');if(!code)return;
 const expectedState=sessionStorage.getItem('studio_oauth_state');
 const verifier=sessionStorage.getItem('studio_oauth_verifier');
 const clientId=sessionStorage.getItem('studio_oauth_client');
 const redirectUri=location.origin+'/studio';
 if(!expectedState||!verifier||!clientId||params.get('state')!==expectedState){authStatus.textContent='Sign-in could not be verified. Please connect again.';return;}
 if(params.has('error')){authStatus.textContent='Google sign-in was cancelled or denied.';return;}
 try{
  const body=new URLSearchParams({grant_type:'authorization_code',client_id:clientId,code,redirect_uri:redirectUri,code_verifier:verifier});
  const response=await fetch('/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  if(!response.ok)throw new Error('Token exchange failed.');
  const result=await response.json();
  if(typeof result.access_token!=='string')throw new Error('No access token was returned.');
  studioAccessToken=result.access_token;
  mcpSessionId=null;mcpInitialized=false;
  authStatus.textContent='Google / YouTube connected for this page session.';
  await loadSavedCharacters();
 }catch(error){authStatus.textContent=error instanceof Error?error.message:'Could not complete sign-in.';}
 finally{sessionStorage.removeItem('studio_oauth_state');sessionStorage.removeItem('studio_oauth_verifier');sessionStorage.removeItem('studio_oauth_client');history.replaceState({},document.title,location.pathname);}
}
connectButton.addEventListener('click',async()=>{
 connectButton.disabled=true;authStatus.textContent='Preparing secure Google sign-in…';
 try{
  let clientId=sessionStorage.getItem('studio_oauth_client');
  if(!clientId){
   const registration=await fetch('/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'Klassyfic Studio',redirect_uris:[location.origin+'/studio'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'})});
   if(!registration.ok)throw new Error('Could not register the Studio OAuth client.');
   const registered=await registration.json();clientId=registered.client_id;
   if(typeof clientId!=='string'||!clientId)throw new Error('OAuth registration returned no client ID.');
   sessionStorage.setItem('studio_oauth_client',clientId);
  }
  const verifier=randomVerifier();const state=crypto.randomUUID();
  sessionStorage.setItem('studio_oauth_verifier',verifier);sessionStorage.setItem('studio_oauth_state',state);
  const challenge=await sha256Base64Url(verifier);
  const authorize=new URL('/authorize',location.origin);
  authorize.search=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:location.origin+'/studio',code_challenge:challenge,code_challenge_method:'S256',state,resource:location.origin+'/mcp'}).toString();
  location.assign(authorize.toString());
 }catch(error){authStatus.textContent=error instanceof Error?error.message:'Could not start sign-in.';connectButton.disabled=false;}
});
finishStudioOAuth();
let mcpSessionId=null;
let mcpInitialized=false;
let mcpRequestId=0;
let activeJobId=null;
let voiceResumeContext=null;
let activeScenePlan=null;
async function mcpRequest(method,params,notification=false){
 if(!studioAccessToken)throw new Error('Connect Google / YouTube first.');
 const headers={'Authorization':'Bearer '+studioAccessToken,'Content-Type':'application/json','Accept':'application/json, text/event-stream'};
 if(mcpSessionId)headers['Mcp-Session-Id']=mcpSessionId;
 const payload={jsonrpc:'2.0',method,...(notification?{}:{id:++mcpRequestId}),...(params===undefined?{}:{params})};
 const response=await fetch('/mcp',{method:'POST',headers,body:JSON.stringify(payload)});
 if(response.status===401){studioAccessToken=null;authStatus.textContent='Session expired. Connect Google again.';throw new Error('Your Studio session expired. Reconnect Google.');}
 if(!response.ok&&response.status!==202)throw new Error('MCP request failed (HTTP '+response.status+').');
 const session=response.headers.get('Mcp-Session-Id');if(session)mcpSessionId=session;
 if(notification||response.status===202)return null;
 const raw=await response.text();
 let message=null;
 try{message=JSON.parse(raw);}catch{
  const dataLine=raw.split('\n').find(line=>line.startsWith('data:'));
  if(dataLine){try{message=JSON.parse(dataLine.slice(5).trim());}catch{}}
 }
 if(!message)throw new Error('Studio received an unreadable MCP response.');
 if(message.error)throw new Error(message.error.message||'MCP request failed.');
 return message.result;
}
async function ensureMcpSession(){
 if(mcpInitialized)return;
 const initialized=await mcpRequest('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'Klassyfic Studio',version:'1.0.0'}});
 if(!initialized?.protocolVersion)throw new Error('MCP initialization did not return a protocol version.');
 await mcpRequest('notifications/initialized',undefined,true);
 mcpInitialized=true;
}
async function callStudioTool(name,args){
 await ensureMcpSession();
 const listed=await mcpRequest('tools/list',{});
 const tool=(listed?.tools||[]).find(item=>item.name===name);
 if(!tool)throw new Error('Required video workflow tool is not available: '+name);
 const result=await mcpRequest('tools/call',{name,arguments:args});
 if(result?.isError)throw new Error((result.content||[]).map(item=>item.text||'').join('\n')||'Video workflow operation failed.');
 const textContent=(result?.content||[]).find(item=>item.type==='text')?.text;
 if(!textContent)throw new Error('Video workflow returned no job details.');
 try{return JSON.parse(textContent);}catch{throw new Error('Video workflow returned invalid job details.');}
}
async function audioFileToBase64(file){
 const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
 for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
 return btoa(binary);
}
async function loadSavedCharacters(){
 const status=document.getElementById('character-library-status');
 const select=document.getElementById('saved-character');
 if(!studioAccessToken)return;
 status.textContent='Loading your private character library…';
 try{
  const records=await callStudioTool('list_animation_characters',{});
  const characters=Array.isArray(records)?records:(Array.isArray(records?.characters)?records.characters:[]);
  select.replaceChildren(new Option('Create a new character',''));
  for(const record of characters){
   if(typeof record?.id!=='string'||typeof record?.character?.name!=='string')continue;
   select.add(new Option(record.character.name+' · v'+(record.version||1),record.id));
  }
  status.textContent=characters.length?characters.length+' private saved character(s) available.':'No saved characters yet. New characters are saved automatically after planning.';
 }catch(error){status.textContent=error instanceof Error?error.message:'Could not load the private character library.';}
}
const form=document.getElementById('brief-form');
const jobControls=document.getElementById('job-controls');
const jobStatus=document.getElementById('job-status');
const languageSelect=document.getElementById('language');
const edgeVoiceSelect=document.getElementById('edge-tts-voice');
function syncEdgeTtsVoices(){
 const voices={Marathi:['mr-IN-AarohiNeural','mr-IN-ManoharNeural'],Hindi:['hi-IN-SwaraNeural','hi-IN-MadhurNeural'],English:['en-IN-NeerjaNeural','en-IN-PrabhatNeural']};
 const allowed=voices[languageSelect?.value]||voices.Marathi;
 for(const option of edgeVoiceSelect.options)option.hidden=!allowed.includes(option.value);
 if(!allowed.includes(edgeVoiceSelect.value))edgeVoiceSelect.value=allowed[0];
}
languageSelect?.addEventListener('change',syncEdgeTtsVoices);syncEdgeTtsVoices();
const createJobButton=document.getElementById('create-job');
const refreshJobButton=document.getElementById('refresh-job');
const resumeVoiceButton=document.getElementById('resume-voice');
function renderSceneEditor(scenePlan,editable=false){
 const editor=document.getElementById('scene-editor'),list=document.getElementById('scene-list');
 if(!scenePlan||!Array.isArray(scenePlan.scenes)||!scenePlan.scenes.length){editor.style.display='none';return;}
 activeScenePlan=scenePlan;editor.style.display='block';list.replaceChildren();
 for(const scene of scenePlan.scenes){
  const card=document.createElement('section');card.style.cssText='padding:12px 0;border-top:1px solid var(--line)';
  const heading=document.createElement('h4');heading.textContent='Scene '+scene.sceneNumber+' · '+scene.durationSeconds+' sec';heading.style.margin='0 0 10px';card.append(heading);
  const field=(labelText,control)=>{
   const wrap=document.createElement('label');wrap.style.cssText='display:block;margin:8px 0;color:#e8ebf1;font-size:12px;font-weight:650';wrap.append(document.createTextNode(labelText));
   control.style.cssText='display:block;width:100%;margin-top:5px';wrap.append(control);card.append(wrap);return control;
  };
  const narration=document.createElement('textarea');narration.value=scene.narration||'';narration.maxLength=1000;narration.rows=3;field('Narration',narration);
  const caption=document.createElement('input');caption.value=scene.onScreenText||'';caption.maxLength=200;field('On-screen caption',caption);
  const duration=document.createElement('input');duration.type='number';duration.min='3';duration.max='30';duration.step='1';duration.value=String(scene.durationSeconds);field('Duration (seconds)',duration);
  const action=document.createElement('select');for(const value of ['idle','wave','talk','walk','run','jump','dance','point','turn','sit'])action.add(new Option(value,value));action.value=scene.characterAction||'talk';field('Primary character action',action);
  const expression=document.createElement('select');for(const value of ['happy','sad','surprised','angry','thinking','neutral'])expression.add(new Option(value,value));expression.value=scene.characterExpression||'happy';field('Primary character expression',expression);
  const shot=document.createElement('select');for(const value of ['wide','medium','close-up','over-shoulder','orbit','tracking'])shot.add(new Option(value,value));shot.value=Array.isArray(scene.cameraCues)&&scene.cameraCues[0]?.shot||'medium';field('Cinematic camera shot',shot);
  const cameraTarget=document.createElement('select');cameraTarget.add(new Option('Scene center',''));for(const actor of (Array.isArray(scene.sceneCast)?scene.sceneCast:[]))cameraTarget.add(new Option(actor.character?.name||actor.id,actor.id));cameraTarget.value=Array.isArray(scene.cameraCues)&&scene.cameraCues[0]?.targetActorId||'';field('Camera focus character',cameraTarget);
  const leadGazeTarget=document.createElement('select');leadGazeTarget.add(new Option('Follow active speaker','speaker'));leadGazeTarget.add(new Option('Look toward camera','camera'));for(const actor of (Array.isArray(scene.sceneCast)?scene.sceneCast.slice(1):[]))leadGazeTarget.add(new Option(actor.character?.name||actor.id,actor.id));leadGazeTarget.value=scene.leadGazeTarget||'speaker';field('Lead character eye focus',leadGazeTarget);
  const cameraTimeline=document.createElement('div');cameraTimeline.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const cameraTimelineTitle=document.createElement('strong');cameraTimelineTitle.textContent='Additional camera shots · up to 8 total';cameraTimelineTitle.style.cssText='display:block;font-size:12px;margin-bottom:6px';cameraTimeline.append(cameraTimelineTitle);
  const cameraShotRows=[];
  const addCameraShot=(initialShot='close-up',initialStart=2.5,initialTarget='')=>{
   if(cameraShotRows.length>=7)return;
   const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:1fr 82px 1fr auto;gap:6px;align-items:end;margin:6px 0';
   const shotLabel=document.createElement('label');shotLabel.style.cssText='font-size:11px;color:#e8ebf1';shotLabel.append(document.createTextNode('Shot'));
   const shotSelect=document.createElement('select');for(const value of ['wide','medium','close-up','over-shoulder','orbit','tracking'])shotSelect.add(new Option(value,value));shotSelect.value=initialShot;shotSelect.style.cssText='display:block;width:100%;margin-top:4px';shotLabel.append(shotSelect);
   const timeLabel=document.createElement('label');timeLabel.style.cssText='font-size:11px;color:#e8ebf1';timeLabel.append(document.createTextNode('Start sec'));
   const timeInput=document.createElement('input');timeInput.type='number';timeInput.min='0.5';timeInput.max='30';timeInput.step='0.5';timeInput.value=String(initialStart);timeInput.style.cssText='display:block;width:100%;margin-top:4px';timeLabel.append(timeInput);
   const targetLabel=document.createElement('label');targetLabel.style.cssText='font-size:11px;color:#e8ebf1';targetLabel.append(document.createTextNode('Focus'));
   const targetSelect=document.createElement('select');targetSelect.add(new Option('Scene center',''));for(const actor of (Array.isArray(scene.sceneCast)?scene.sceneCast:[]))targetSelect.add(new Option(actor.character?.name||actor.id,actor.id));targetSelect.value=initialTarget;targetSelect.style.cssText='display:block;width:100%;margin-top:4px';targetLabel.append(targetSelect);
   const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Remove';remove.addEventListener('click',()=>{cameraShotRows.splice(cameraShotRows.findIndex(item=>item.row===row),1);row.remove();});
   row.append(shotLabel,timeLabel,targetLabel,remove);cameraTimeline.append(row);cameraShotRows.push({row,shotSelect,timeInput,targetSelect});
  };
  const existingCameraCues=Array.isArray(scene.cameraCues)?scene.cameraCues.slice(1,8):[];
  for(const cue of existingCameraCues)addCameraShot(cue.shot,Number(cue.startSeconds)||2.5,cue.targetActorId||'');
  const addCameraShotButton=document.createElement('button');addCameraShotButton.type='button';addCameraShotButton.className='secondary';addCameraShotButton.textContent='Add camera shot';addCameraShotButton.addEventListener('click',()=>addCameraShot());cameraTimeline.append(addCameraShotButton);card.append(cameraTimeline);
  const cameraPathPanel=document.createElement('details');cameraPathPanel.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const cameraPathSummary=document.createElement('summary');cameraPathSummary.textContent='Advanced 3D camera path · start/end framing';cameraPathPanel.append(cameraPathSummary);
  const priorCameraPaths=Array.isArray(scene.cameraPathCues)?scene.cameraPathCues:[];
  let selectedPathIndex=priorCameraPaths.length?0:-1;
  const pathSelect=document.createElement('select');pathSelect.style.cssText='display:block;width:100%;margin:6px 0';
  const refreshPathOptions=()=>{pathSelect.replaceChildren();priorCameraPaths.forEach((cue,index)=>pathSelect.add(new Option('Camera path '+(index+1)+' · '+Number(cue.startSeconds||0).toFixed(1)+'–'+Number(cue.endSeconds||0).toFixed(1)+' sec',String(index)));pathSelect.add(new Option('New camera path','new'));pathSelect.value=selectedPathIndex>=0?String(selectedPathIndex):'new';};
  refreshPathOptions();cameraPathPanel.append(pathSelect);
  const priorPath=selectedPathIndex>=0?priorCameraPaths[selectedPathIndex]:null;
  const priorPoints=Array.isArray(priorPath?.waypoints)?priorPath.waypoints:[];
  const pathStart=priorPoints[0]||{x:6,y:-11,z:5};
  const pathEnd=priorPoints[priorPoints.length-1]||{x:4.5,y:-9.5,z:4.5};
  const pathEnabled=document.createElement('input');pathEnabled.type='checkbox';pathEnabled.checked=!!priorPath;
  const pathEnableLabel=document.createElement('label');pathEnableLabel.style.cssText='display:flex;gap:8px;align-items:center;margin:8px 0;font-size:12px';pathEnableLabel.append(pathEnabled,document.createTextNode('Use custom smooth camera path'));cameraPathPanel.append(pathEnableLabel);
  const pathTiming=document.createElement('div');pathTiming.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';
  const pathStartTime=document.createElement('input');pathStartTime.type='number';pathStartTime.min='0';pathStartTime.max='30';pathStartTime.step='0.1';pathStartTime.value=String(priorPath?.startSeconds??0);field('Path start (sec)',pathStartTime);pathTiming.append(pathStartTime.parentElement);
  const pathEndTime=document.createElement('input');pathEndTime.type='number';pathEndTime.min='0.1';pathEndTime.max='30';pathEndTime.step='0.1';pathEndTime.value=String(priorPath?.endSeconds??scene.durationSeconds??10);field('Path end (sec)',pathEndTime);pathTiming.append(pathEndTime.parentElement);
  cameraPathPanel.append(pathTiming);
  const pathWaypointRows=[];
  const addPathWaypoint=(point={x:0,y:-10,z:5,targetX:0,targetY:0,targetZ:2.2,zoom:1})=>{
   if(pathWaypointRows.length>=12)return;
   const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:5px;align-items:end;margin:7px 0;padding:7px;border:1px solid var(--line);border-radius:6px';
   const inputs={};
   for(const [key,label,min,max,step,fallback] of [['x','X',-20,20,0.1,0],['y','Depth',-20,20,0.1,-10],['z','Height',0.2,20,0.1,5],['targetX','Focus X',-20,20,0.1,0],['targetY','Focus depth',-20,20,0.1,0],['targetZ','Focus height',-20,20,0.1,2.2],['zoom','Zoom',0.65,1.6,0.05,1]]){
    const labelNode=document.createElement('label');labelNode.style.cssText='font-size:10px;color:#e8ebf1';labelNode.append(document.createTextNode(label));
    const input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(Number.isFinite(point[key])?point[key]:fallback);input.style.cssText='display:block;width:100%;margin-top:3px';labelNode.append(input);row.append(labelNode);inputs[key]=input;
   }
   const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='×';remove.title='Remove waypoint';remove.disabled=pathWaypointRows.length<2;remove.addEventListener('click',()=>{if(pathWaypointRows.length<=2)return;pathWaypointRows.splice(pathWaypointRows.findIndex(item=>item.row===row),1);row.remove();pathWaypointRows.forEach(item=>item.remove.disabled=pathWaypointRows.length<=2);});row.append(remove);
   cameraPathPanel.insertBefore(row,pathAddButton);pathWaypointRows.push({row,inputs,remove});pathWaypointRows.forEach(item=>item.remove.disabled=pathWaypointRows.length<=2);pathAddButton.disabled=pathWaypointRows.length>=12;
  };
  const pathAddButton=document.createElement('button');pathAddButton.type='button';pathAddButton.className='secondary';pathAddButton.textContent='Add camera waypoint';cameraPathPanel.append(pathAddButton);
  for(const point of (priorPoints.length>=2?priorPoints:[pathStart,pathEnd]))addPathWaypoint(point);
  pathAddButton.addEventListener('click',()=>addPathWaypoint(pathWaypointRows[pathWaypointRows.length-1]?.inputs?Object.fromEntries(Object.entries(pathWaypointRows[pathWaypointRows.length-1].inputs).map(([key,input])=>[key,Number(input.value)])):undefined));
  const pathActions=document.createElement('div');pathActions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:8px 0';
  const newPathButton=document.createElement('button');newPathButton.type='button';newPathButton.className='secondary';newPathButton.textContent='New camera path';
  const deletePathButton=document.createElement('button');deletePathButton.type='button';deletePathButton.className='secondary';deletePathButton.textContent='Delete selected path';
  const loadPath=(index)=>{selectedPathIndex=index;const cue=index>=0?priorCameraPaths[index]:null;pathEnabled.checked=!!cue;pathStartTime.value=String(cue?.startSeconds??0);pathEndTime.value=String(cue?.endSeconds??scene.durationSeconds??10);for(const item of pathWaypointRows)item.row.remove();pathWaypointRows.splice(0);const points=Array.isArray(cue?.waypoints)&&cue.waypoints.length>=2?cue.waypoints:[{x:6,y:-11,z:5,targetX:0,targetY:0,targetZ:2.2,zoom:1},{x:4.5,y:-9.5,z:4.5,targetX:0,targetY:0,targetZ:2.2,zoom:1}];for(const point of points.slice(0,12))addPathWaypoint(point);refreshPathOptions();deletePathButton.disabled=index<0;};
  pathSelect.addEventListener('change',()=>loadPath(pathSelect.value==='new'?-1:Number(pathSelect.value)));
  newPathButton.addEventListener('click',()=>loadPath(-1));
  deletePathButton.addEventListener('click',()=>{if(selectedPathIndex<0)return;priorCameraPaths.splice(selectedPathIndex,1);loadPath(priorCameraPaths.length?Math.min(selectedPathIndex,priorCameraPaths.length-1):-1);});
  pathActions.append(newPathButton,deletePathButton);cameraPathPanel.append(pathActions);deletePathButton.disabled=selectedPathIndex<0;
  const pathHint=document.createElement('p');pathHint.className='hint';pathHint.textContent='Author 2–12 camera waypoints with position, focus target and zoom. The renderer interpolates a smooth Catmull–Rom path between them.';cameraPathPanel.append(pathHint);card.append(cameraPathPanel);
  const rig=document.createElement('select');for(const value of ['stylized','chibi','heroic','athletic','long-limbed','miniature'])rig.add(new Option(value,value));rig.value=scene.rigProfile||'stylized';field('Reusable 3D character rig',rig);
  const lighting=document.createElement('select');for(const value of ['cinematic','warm','night','magic','studio','dramatic','softbox','golden-hour'])lighting.add(new Option(value,value));lighting.value=scene.lookPreset||'cinematic';field('3D lighting preset',lighting);
  const particles=document.createElement('select');for(const value of ['none','magic','sparkles','dust','rain'])particles.add(new Option(value,value));particles.value=scene.particleEffect||'none';field('3D particle effect',particles);
  const priorRenderFx=scene.renderFx&&typeof scene.renderFx==='object'?scene.renderFx:{};
  const renderFxPanel=document.createElement('details');renderFxPanel.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const renderFxSummary=document.createElement('summary');renderFxSummary.textContent='Cinematic rendering · terrain · atmosphere · suspension';renderFxPanel.append(renderFxSummary);
  const renderFxFields={};
  const addRenderFxToggle=(key,label,checked)=>{const input=document.createElement('input');input.type='checkbox';input.checked=!!checked;const wrap=document.createElement('label');wrap.style.cssText='display:flex;gap:8px;align-items:center;margin:8px 0;font-size:12px';wrap.append(input,document.createTextNode(label));renderFxPanel.append(wrap);renderFxFields[key]=input;};
  const addRenderFxNumber=(key,label,min,max,step,value)=>{const input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(value);field(label,input);renderFxPanel.append(input.parentElement);renderFxFields[key]=input;};
  addRenderFxToggle('motionBlur','Enable cinematic motion blur',priorRenderFx.motionBlur!==false);
  addRenderFxNumber('motionBlurShutter','Motion blur shutter angle',0,1,0.01,priorRenderFx.motionBlurShutter??0.35);
  addRenderFxToggle('useHdri','Use mounted HDRI environment',priorRenderFx.useHdri!==false);
  addRenderFxNumber('hdriStrength','HDRI environment strength',0,5,0.05,priorRenderFx.hdriStrength??0.8);
  addRenderFxNumber('hdriRotation','HDRI environment rotation (degrees)',-360,360,1,priorRenderFx.hdriRotation??0);
  addRenderFxNumber('softShadowScale','Soft shadow size multiplier',0.25,3,0.05,priorRenderFx.softShadowScale??1);
  addRenderFxNumber('materialScale','Procedural material texture scale',0.25,3,0.05,priorRenderFx.materialDetail?.scale??1);
  addRenderFxNumber('normalStrength','Procedural normal intensity',0,2,0.05,priorRenderFx.materialDetail?.normalStrength??1);
  addRenderFxNumber('roughnessVariation','Roughness texture variation',0,0.5,0.01,priorRenderFx.materialDetail?.roughnessVariation??0.18);
  const addRenderFxPath=(key,label,value)=>{const input=document.createElement('input');input.type='text';input.maxLength=1024;input.placeholder='/data/assets/texture.png';input.value=typeof value==='string'?value:'';field(label,input);renderFxPanel.append(input.parentElement);renderFxFields[key]=input;};
  addRenderFxPath('hdriPath','Mounted HDRI image path',priorRenderFx.hdriPath);
  addRenderFxPath('normalMapPath','Tangent-space normal map path',priorRenderFx.materialDetail?.normalMapPath);
  addRenderFxNumber('normalMapStrength','Normal map strength',0,2,0.05,priorRenderFx.materialDetail?.normalMapStrength??1);
  addRenderFxPath('roughnessMapPath','Bitmap roughness map path',priorRenderFx.materialDetail?.roughnessMapPath);
  addRenderFxNumber('cyclesSamples','Cycles render samples',12,128,4,priorRenderFx.renderQuality?.samples??32);
  addRenderFxToggle('cyclesDenoise','Enable Cycles denoising',priorRenderFx.renderQuality?.denoise!==false);
  addRenderFxToggle('cyclesAdaptive','Enable adaptive sampling',priorRenderFx.renderQuality?.adaptiveSampling!==false);
  addRenderFxNumber('cyclesThreshold','Adaptive noise threshold',0.005,0.1,0.005,priorRenderFx.renderQuality?.noiseThreshold??0.02);
  addRenderFxNumber('aoStrength','Ambient occlusion strength',0,0.65,0.01,priorRenderFx.ambientOcclusion?.strength??0.18);
  addRenderFxNumber('aoDistance','Ambient occlusion distance',0.02,2,0.02,priorRenderFx.ambientOcclusion?.distance??0.35);
  addRenderFxNumber('particleCount','Particle count',4,100,1,priorRenderFx.particles?.count??28);
  addRenderFxNumber('particleSpeed','Particle speed',0.1,4,0.1,priorRenderFx.particles?.speed??1);
  addRenderFxNumber('particleWind','Particle wind',-2,2,0.05,priorRenderFx.particles?.wind??0.08);
  addRenderFxNumber('particleDrag','Particle air drag',0,3,0.05,priorRenderFx.particles?.drag??0.35);
  addRenderFxNumber('particleBounce','Particle ground restitution',0,0.9,0.05,priorRenderFx.particles?.restitution??0.28);
  addRenderFxToggle('terrain','Enable procedural terrain deformation',priorRenderFx.terrain?.enabled===true);
  addRenderFxNumber('terrainStrength','Terrain deformation strength',0,1.5,0.01,priorRenderFx.terrain?.strength??0.18);
  addRenderFxNumber('terrainScale','Terrain noise scale',0.15,8,0.05,priorRenderFx.terrain?.scale??2.4);
  addRenderFxNumber('terrainDetail','Terrain noise detail octaves',0,6,1,priorRenderFx.terrain?.detail??4);
  addRenderFxToggle('terrainRidged','Use sharper ridged terrain noise',priorRenderFx.terrain?.ridged!==false);
  addRenderFxNumber('volumetricDensity','Volumetric fog density',0,0.08,0.002,priorRenderFx.volumetricDensity??0);
  addRenderFxNumber('volumetricAnisotropy','Volumetric light scattering',-0.8,0.8,0.05,priorRenderFx.volumetricAnisotropy??0.25);
  addRenderFxNumber('volumetricEmission','Volumetric glow',0,2,0.05,priorRenderFx.volumetricEmission??0);
  addRenderFxToggle('suspension','Enable spring-damper vehicle suspension simulation',priorRenderFx.suspension?.enabled===true);
  addRenderFxNumber('suspensionStiffness','Suspension stiffness',4,80,1,priorRenderFx.suspension?.stiffness??28);
  addRenderFxNumber('suspensionDamping','Suspension damping',0.2,18,0.1,priorRenderFx.suspension?.damping??6.5);
  addRenderFxNumber('suspensionWheelBase','Suspension wheelbase',1.2,4,0.05,priorRenderFx.suspension?.wheelBase??2.2);
  addRenderFxNumber('suspensionTrackWidth','Suspension track width',0.8,2.5,0.05,priorRenderFx.suspension?.trackWidth??1.35);
  addRenderFxNumber('suspensionTravel','Suspension travel',0.04,0.35,0.01,priorRenderFx.suspension?.travel??0.18);
  addRenderFxNumber('gradeExposure','Color grade exposure',-3,3,0.1,priorRenderFx.colorGrade?.exposure??0);
  addRenderFxNumber('gradeGamma','Color grade gamma',0.8,1.2,0.01,priorRenderFx.colorGrade?.gamma??1);
  const gradeLook=document.createElement('select');
  for(const value of ['AgX - Medium High Contrast','AgX - High Contrast','AgX - Medium Low Contrast','AgX - Base Contrast'])gradeLook.add(new Option(value,value));
  gradeLook.value=priorRenderFx.colorGrade?.look||'AgX - Medium High Contrast';
  field('Cinematic color grade look',gradeLook);renderFxFields.gradeLook=gradeLook;
  card.append(renderFxPanel);
  const handActor=document.createElement('select');handActor.add(new Option('Lead character','lead'));for(const actor of (Array.isArray(scene.sceneCast)?scene.sceneCast.slice(1):[]))handActor.add(new Option(actor.character?.name||actor.id,actor.id));field('Gesture character',handActor);
  const leftHand=document.createElement('select');for(const value of ['auto','open','fist','point','grip','pinch','wave'])leftHand.add(new Option(value,value));leftHand.value='auto';field('Left hand gesture',leftHand);
  const rightHand=document.createElement('select');for(const value of ['auto','open','fist','point','grip','pinch','wave'])rightHand.add(new Option(value,value));rightHand.value='auto';field('Right hand gesture',rightHand);
  const propGripPanel=document.createElement('details');propGripPanel.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const propGripSummary=document.createElement('summary');propGripSummary.textContent='3D prop contact · palm alignment';propGripPanel.append(propGripSummary);
  const priorPropInteractions=Array.isArray(scene.propInteractions)?scene.propInteractions:[];
  const priorGrip=priorPropInteractions.find(item=>item.state==='release')||priorPropInteractions.find(item=>['grip','transfer','approach','reach','touch'].includes(item.state))||null;
  const gripFields={};
  for(const [key,label,min,max,step] of [['x','Grip offset X',-0.5,0.5,0.01],['y','Grip offset Y',-0.5,0.5,0.01],['z','Grip offset Z',-0.5,0.5,0.01],['rx','Grip rotation X°',-180,180,1],['ry','Grip rotation Y°',-180,180,1],['rz','Grip rotation Z°',-180,180,1]]){
    const input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);
    const index=key==='x'?0:key==='y'?1:key==='z'?2:key==='rx'?0:key==='ry'?1:2;
    const source=key.startsWith('r')?priorGrip?.gripRotation?.[index]:priorGrip?.gripOffset?.[index];
    input.value=String(key.startsWith('r')?(Number(source??0)*180/Math.PI):(source??0));field(label,input);gripFields[key]=input;
  }
  const physicsFields={};
  for(const [key,label,min,max,step,fallback] of [['restitution','Ground bounce',0,0.9,0.05,0.34],['friction','Ground friction',0,0.9,0.05,0.22]]){
    const input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(priorGrip?.[key]??fallback);field(label,input);physicsFields[key]=input;
  }
  const propGripHint=document.createElement('p');propGripHint.className='hint';propGripHint.textContent=priorGrip?'Offsets and rotations are relative to the animated palm. Ground bounce and friction apply to the selected release cue.':'Add prop interaction cues to this scene first; palm alignment controls will then be available.';propGripPanel.append(propGripHint);propGripPanel.style.opacity=priorGrip?'1':'0.65';card.append(propGripPanel);
  const ikPanel=document.createElement('details');ikPanel.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const ikSummary=document.createElement('summary');ikSummary.textContent='Advanced arm IK · reach target';ikPanel.append(ikSummary);
  const ikEnabled=document.createElement('input');ikEnabled.type='checkbox';ikEnabled.checked=Array.isArray(scene.armTargets)&&scene.armTargets.length>0;
  const ikEnabledLabel=document.createElement('label');ikEnabledLabel.style.cssText='display:flex;gap:8px;align-items:center;margin:8px 0;font-size:12px';ikEnabledLabel.append(ikEnabled,document.createTextNode('Animate selected hand toward a 3D target'));ikPanel.append(ikEnabledLabel);
  const ikHand=document.createElement('select');ikHand.add(new Option('Right','right'));ikHand.add(new Option('Left','left'));ikHand.value=scene.armTargets?.[0]?.hand||'right';field('IK hand',ikHand);
  const priorIk=Array.isArray(scene.armTargets)?scene.armTargets[0]:null;
  const ikX=document.createElement('input');ikX.type='number';ikX.min='-4';ikX.max='4';ikX.step='0.1';ikX.value=String(priorIk?.targetX??1.2);field('IK target X',ikX);
  const ikZ=document.createElement('input');ikZ.type='number';ikZ.min='0.25';ikZ.max='4.8';ikZ.step='0.1';ikZ.value=String(priorIk?.targetZ??2.1);field('IK target height',ikZ);
  const ikPoleX=document.createElement('input');ikPoleX.type='number';ikPoleX.min='-5';ikPoleX.max='5';ikPoleX.step='0.1';ikPoleX.value=String(priorIk?.poleX??(ikHand.value==='right'?0.9:-0.9));field('IK elbow pole X',ikPoleX);
  const ikPoleZ=document.createElement('input');ikPoleZ.type='number';ikPoleZ.min='0';ikPoleZ.max='6';ikPoleZ.step='0.1';ikPoleZ.value=String(priorIk?.poleZ??2.4);field('IK elbow pole height',ikPoleZ);
  const ikHint=document.createElement('p');ikHint.className='hint';ikHint.textContent='The analytic two-bone solver bends shoulder and elbow toward this bounded scene-space target.';ikPanel.append(ikHint);card.append(ikPanel);
  const legIkPanel=document.createElement('details');legIkPanel.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const legIkSummary=document.createElement('summary');legIkSummary.textContent='Advanced leg IK · planted foot target';legIkPanel.append(legIkSummary);
  const legIkEnabled=document.createElement('input');legIkEnabled.type='checkbox';legIkEnabled.checked=Array.isArray(scene.legTargets)&&scene.legTargets.length>0;
  const legIkLabel=document.createElement('label');legIkLabel.style.cssText='display:flex;gap:8px;align-items:center;margin:8px 0;font-size:12px';legIkLabel.append(legIkEnabled,document.createTextNode('Animate selected foot toward a 3D target'));legIkPanel.append(legIkLabel);
  const legIkSide=document.createElement('select');legIkSide.add(new Option('Right','right'));legIkSide.add(new Option('Left','left'));legIkSide.value=scene.legTargets?.[0]?.leg||'right';field('IK leg',legIkSide);
  const priorLegIk=Array.isArray(scene.legTargets)?scene.legTargets[0]:null;
  const legIkY=document.createElement('input');legIkY.type='number';legIkY.min='-3';legIkY.max='3';legIkY.step='0.05';legIkY.value=String(priorLegIk?.targetY??-0.02);field('Foot depth Y',legIkY);
  const legIkZ=document.createElement('input');legIkZ.type='number';legIkZ.min='0.08';legIkZ.max='3.5';legIkZ.step='0.05';legIkZ.value=String(priorLegIk?.targetZ??0.2);field('Foot height Z',legIkZ);
  const legPoleY=document.createElement('input');legPoleY.type='number';legPoleY.min='-5';legPoleY.max='5';legPoleY.step='0.1';legPoleY.value=String(priorLegIk?.poleY??-0.8);field('Knee pole depth',legPoleY);
  const legPoleZ=document.createElement('input');legPoleZ.type='number';legPoleZ.min='0';legPoleZ.max='6';legPoleZ.step='0.1';legPoleZ.value=String(priorLegIk?.poleZ??0.8);field('Knee pole height',legPoleZ);
  const legIkHint=document.createElement('p');legIkHint.className='hint';legIkHint.textContent='The two-bone leg solver blends hip and knee rotations toward a bounded foot target for planted-foot posing.';legIkPanel.append(legIkHint);card.append(legIkPanel);
  const fingerDetails=document.createElement('details');fingerDetails.style.cssText='margin:8px 0;padding:10px;border:1px solid var(--line);border-radius:8px';
  const fingerSummary=document.createElement('summary');fingerSummary.textContent='Custom finger curl · advanced';fingerDetails.append(fingerSummary);
  const fingerHand=document.createElement('select');fingerHand.add(new Option('Left','left'));fingerHand.add(new Option('Right','right'));fingerDetails.append(fingerHand);
  const fingerNames=['Index','Middle','Ring','Little','Thumb'],fingerSliders=[];
  for(const name of fingerNames){
   const wrap=document.createElement('label');wrap.style.cssText='display:block;margin:7px 0;font-size:12px;color:#e8ebf1';wrap.append(document.createTextNode(name+' curl'));
   const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='1';slider.step='0.05';slider.value='0.5';slider.style.cssText='display:block;width:100%';wrap.append(slider);fingerDetails.append(wrap);fingerSliders.push(slider);
  }
  const fingerHint=document.createElement('p');fingerHint.className='hint';fingerHint.textContent='0 = straight, 1 = fully curled. When enabled, these values override the selected gesture for the chosen hand.';fingerDetails.append(fingerHint);
  const customFingerToggle=document.createElement('input');customFingerToggle.type='checkbox';customFingerToggle.id='custom-finger-curls';
  const customFingerLabel=document.createElement('label');customFingerLabel.style.cssText='display:flex;gap:8px;align-items:center;margin-top:8px';customFingerLabel.append(customFingerToggle,document.createTextNode('Use custom finger values'));fingerDetails.append(customFingerLabel);card.append(fingerDetails);
  const instructions=document.createElement('textarea');instructions.rows=2;instructions.maxLength=2000;instructions.placeholder='उदा. Scene मध्ये character हळू चालू दे आणि चेहऱ्यावर आश्चर्य दाखव…';field('Natural-language revision (optional)',instructions);
  const soundscape=document.createElement('div');soundscape.style.cssText='margin:12px 0;padding:12px;border:1px solid var(--line);border-radius:10px';
  const soundTitle=document.createElement('strong');soundTitle.textContent='Soundscape · music / ambience / SFX';soundscape.append(soundTitle);
  const soundHint=document.createElement('p');soundHint.className='hint';soundHint.textContent='Upload your licensed WAV or MP3 tracks. Dialogue is kept, music is ducked under speech, and the final mix is rendered locally.';soundscape.append(soundHint);
  const duckingControls={};
  const duckingPanel=document.createElement('details');duckingPanel.style.cssText='margin:8px 0;padding:8px;border:1px solid var(--line);border-radius:8px';
  const duckingSummary=document.createElement('summary');duckingSummary.textContent='Advanced dialogue ducking';duckingPanel.append(duckingSummary);
  for(const [key,label,min,max,step,value] of [['ratio','Compression ratio',1,20,0.5,8],['attackMs','Attack (ms)',1,1000,1,18],['releaseMs','Release (ms)',20,3000,10,420],['thresholdDb','Threshold (dB)',-60,-6,1,-29]]){
   const row=document.createElement('label');row.style.cssText='display:block;margin:8px 0;font-size:12px;color:#e8ebf1';row.append(document.createTextNode(label));
   const input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.value=String(value);input.style.cssText='display:block;width:100%;margin-top:4px';row.append(input);duckingPanel.append(row);duckingControls[key]=input;
  }
  soundscape.append(duckingPanel);
  const soundInputs={};
  for(const role of ['music','ambience','sfx']){
   const wrap=document.createElement('label');wrap.style.cssText='display:block;margin:9px 0;color:#e8ebf1;font-size:12px;font-weight:650';wrap.append(document.createTextNode(role[0].toUpperCase()+role.slice(1)+' track'));
   const file=document.createElement('input');file.type='file';file.accept='.wav,.mp3,audio/wav,audio/mpeg';file.style.cssText='display:block;width:100%;margin-top:5px';wrap.append(file);
   const gain=document.createElement('input');gain.type='range';gain.min='-36';gain.max='12';gain.step='1';gain.value=role==='music'?'-14':role==='ambience'?'-20':'-10';gain.style.cssText='display:block;width:100%;margin-top:5px';wrap.append(gain);
   const gainLabel=document.createElement('span');gainLabel.textContent='Gain: '+gain.value+' dB';gain.addEventListener('input',()=>gainLabel.textContent='Gain: '+gain.value+' dB');wrap.append(gainLabel);
   const fadeIn=document.createElement('input');fadeIn.type='number';fadeIn.min='0';fadeIn.max='30';fadeIn.step='0.1';fadeIn.value='0';fadeIn.placeholder='Fade-in seconds';fadeIn.setAttribute('aria-label',role+' fade-in seconds');fadeIn.style.cssText='display:block;width:100%;margin-top:5px';wrap.append(fadeIn);
   const fadeOut=document.createElement('input');fadeOut.type='number';fadeOut.min='0';fadeOut.max='30';fadeOut.step='0.1';fadeOut.value='0';fadeOut.placeholder='Fade-out seconds';fadeOut.setAttribute('aria-label',role+' fade-out seconds');fadeOut.style.cssText='display:block;width:100%;margin-top:5px';wrap.append(fadeOut);
   const duration=document.createElement('input');duration.type='number';duration.min='0.1';duration.max='3600';duration.step='0.1';duration.placeholder='Track duration (required for fade-out)';duration.setAttribute('aria-label',role+' duration seconds');duration.style.cssText='display:block;width:100%;margin-top:5px';wrap.append(duration);
   soundInputs[role]={file,gain,fadeIn,fadeOut,duration};soundscape.append(wrap);
  }
  const mixButton=document.createElement('button');mixButton.type='button';mixButton.className='primary';mixButton.textContent='Mix soundscape + queue private render';
  mixButton.addEventListener('click',async()=>{
   const tracks=[];
   try{
    for(const role of ['music','ambience','sfx']){
     const file=soundInputs[role].file.files?.[0];if(!file)continue;
     if(file.size>8*1024*1024)throw new Error(role+' file exceeds 8 MiB.');
     const extension=file.name.toLowerCase().split('.').pop();
     const mimeType=file.type==='audio/wav'||file.type==='audio/x-wav'||extension==='wav'?'audio/wav':file.type==='audio/mpeg'||extension==='mp3'?'audio/mpeg':'';
     if(!mimeType)throw new Error(role+' must be a WAV or MP3 file.');
     const fadeInSeconds=Number(soundInputs[role].fadeIn.value),fadeOutSeconds=Number(soundInputs[role].fadeOut.value),durationText=soundInputs[role].duration.value.trim(),durationSeconds=durationText?Number(durationText):undefined;
     if(!Number.isFinite(fadeInSeconds)||fadeInSeconds<0||fadeInSeconds>30||!Number.isFinite(fadeOutSeconds)||fadeOutSeconds<0||fadeOutSeconds>30)throw new Error(role+' fade durations must be between 0 and 30 seconds.');
     if(fadeOutSeconds>0&&(!Number.isFinite(durationSeconds)||durationSeconds<=0||fadeOutSeconds>durationSeconds))throw new Error(role+' fade-out requires a valid track duration at least as long as the fade.');
     if(durationSeconds!==undefined&&fadeInSeconds>durationSeconds)throw new Error(role+' fade-in cannot exceed the configured track duration.');
     tracks.push({role,audioBase64:await audioFileToBase64(file),mimeType,startSeconds:0,gainDb:Number(soundInputs[role].gain.value),fadeInSeconds,fadeOutSeconds,...(durationSeconds?{durationSeconds}:{})});
    }
    if(!tracks.length)throw new Error('Choose at least one music, ambience or SFX file.');
    mixButton.disabled=true;jobStatus.textContent='Mixing dialogue, music, ambience and SFX locally…';
    const duckingSettings=Object.fromEntries(Object.entries(duckingControls).map(([key,input])=>[key,Number(input.value)]));
    if(Object.values(duckingControls).some(input=>!Number.isFinite(Number(input.value))||Number(input.value)<Number(input.min)||Number(input.value)>Number(input.max)))throw new Error('Dialogue ducking controls are outside supported bounds.');
    await callStudioTool('mix_video_scene_soundscape',{jobId:activeJobId,sceneNumber:scene.sceneNumber,tracks,ducking:true,duckingSettings});
    await callStudioTool('revise_video_scene',{jobId:activeJobId,sceneNumber:scene.sceneNumber,patch:{}});
    jobStatus.textContent='Scene '+scene.sceneNumber+' soundscape mixed and private render revision queued. Refresh render status when ready.';
   }catch(error){jobStatus.textContent=error instanceof Error?error.message:'Could not mix this scene soundscape.';}
   finally{mixButton.disabled=false;}
  });
  soundscape.append(mixButton);
  const resetSound=document.createElement('button');resetSound.type='button';resetSound.className='primary';resetSound.textContent='Restore dialogue-only audio';
  resetSound.style.marginTop='8px';
  resetSound.addEventListener('click',async()=>{
   resetSound.disabled=true;
   try{
    await callStudioTool('mix_video_scene_soundscape',{jobId:activeJobId,sceneNumber:scene.sceneNumber,tracks:[],ducking:true});
    await callStudioTool('revise_video_scene',{jobId:activeJobId,sceneNumber:scene.sceneNumber,patch:{}});
    jobStatus.textContent='Scene '+scene.sceneNumber+' restored to dialogue-only audio. Private render revision queued.';
   }catch(error){jobStatus.textContent=error instanceof Error?error.message:'Could not restore dialogue-only audio.';}
   finally{resetSound.disabled=false;}
  });
  soundscape.append(resetSound);card.append(soundscape);
  const save=document.createElement('button');save.type='button';save.className='primary';save.textContent='Save scene revision';save.disabled=!editable;
  save.addEventListener('click',async()=>{
   const seconds=Number(duration.value);
   if(!Number.isInteger(seconds)||seconds<3||seconds>30){jobStatus.textContent='Scene duration must be between 3 and 30 seconds.';return;}
   save.disabled=true;jobStatus.textContent='Saving scene '+scene.sceneNumber+' and queuing a private revision…';
   const cameraStarts=cameraShotRows.map(item=>({shot:item.shotSelect.value,startSeconds:Number(item.timeInput.value),targetActorId:item.targetSelect.value})).sort((a,b)=>a.startSeconds-b.startSeconds);
   if(cameraStarts.some((item,index)=>!Number.isFinite(item.startSeconds)||item.startSeconds<0.5||item.startSeconds>seconds-0.5||(index>0&&item.startSeconds-cameraStarts[index-1].startSeconds<0.5))){jobStatus.textContent='Each additional camera shot must start at least 0.5 seconds after the previous shot and leave 0.5 seconds before the scene ends.';save.disabled=false;return;}
   const cameraSegments=[{shot:shot.value,startSeconds:0,targetActorId:cameraTarget.value},...cameraStarts];
   const cameraCues=cameraSegments.map((item,index)=>{const endSeconds=cameraSegments[index+1]?.startSeconds??seconds;return {shot:item.shot,startSeconds:item.startSeconds,endSeconds,blendSeconds:Math.min(0.25,(endSeconds-item.startSeconds)/2),...(item.targetActorId?{targetActorId:item.targetActorId}:{})};});
   if(ikEnabled.checked&&(!Number.isFinite(Number(ikX.value))||Number(ikX.value)<-4||Number(ikX.value)>4||!Number.isFinite(Number(ikZ.value))||Number(ikZ.value)<0.25||Number(ikZ.value)>4.8||!Number.isFinite(Number(ikPoleX.value))||Number(ikPoleX.value)<-5||Number(ikPoleX.value)>5||!Number.isFinite(Number(ikPoleZ.value))||Number(ikPoleZ.value)<0||Number(ikPoleZ.value)>6)){jobStatus.textContent="Arm IK target or elbow pole coordinates are outside supported bounds.";save.disabled=false;return;}
   if(legIkEnabled.checked&&(!Number.isFinite(Number(legIkY.value))||Number(legIkY.value)<-3||Number(legIkY.value)>3||!Number.isFinite(Number(legIkZ.value))||Number(legIkZ.value)<0.08||Number(legIkZ.value)>3.5||!Number.isFinite(Number(legPoleY.value))||Number(legPoleY.value)<-5||Number(legPoleY.value)>5||!Number.isFinite(Number(legPoleZ.value))||Number(legPoleZ.value)<0||Number(legPoleZ.value)>6)){jobStatus.textContent="Leg IK foot target or knee pole coordinates are outside supported bounds.";save.disabled=false;return;}
   const pathStartSeconds=Number(pathStartTime.value),pathEndSeconds=Number(pathEndTime.value);
   if(pathEnabled.checked&&(!Number.isFinite(pathStartSeconds)||!Number.isFinite(pathEndSeconds)||pathStartSeconds<0||pathEndSeconds<=pathStartSeconds||pathEndSeconds>seconds)){jobStatus.textContent="Camera path start/end times must fit inside the scene duration.";save.disabled=false;return;}
   const cameraPathCues=priorCameraPaths.slice();
   if(pathEnabled.checked){const editedPath={startSeconds:pathStartSeconds,endSeconds:pathEndSeconds,blendSeconds:Math.min(0.3,(pathEndSeconds-pathStartSeconds)/4),waypoints:pathWaypointRows.map(({inputs})=>Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,Number(input.value)])))};if(selectedPathIndex>=0)cameraPathCues[selectedPathIndex]=editedPath;else if(cameraPathCues.length<12)cameraPathCues.push(editedPath);else{jobStatus.textContent='A maximum of 12 camera paths is supported.';save.disabled=false;return;}}else if(selectedPathIndex>=0)cameraPathCues.splice(selectedPathIndex,1);
   if(cameraPathCues.some(cue=>cue.waypoints.some(point=>![point.x,point.y,point.targetX,point.targetY,point.targetZ,point.z,point.zoom].every(Number.isFinite)||point.x < -20||point.x > 20||point.y < -20||point.y > 20||point.z < 0.2||point.z > 20||point.targetX < -20||point.targetX > 20||point.targetY < -20||point.targetY > 20||point.targetZ < -20||point.targetZ > 20||point.zoom < 0.65||point.zoom > 1.6))){jobStatus.textContent="Camera path position, focus or zoom coordinates are outside supported bounds.";save.disabled=false;return;}
   const propGripValid=Object.values(gripFields).every(input=>Number.isFinite(Number(input.value))&&Number(input.value)>=Number(input.min)&&Number(input.value)<=Number(input.max));
   const propPhysicsValid=Object.values(physicsFields).every(input=>Number.isFinite(Number(input.value))&&Number(input.value)>=Number(input.min)&&Number(input.value)<=Number(input.max));
   if(priorGrip&&(!propGripValid||!propPhysicsValid)){jobStatus.textContent="Prop grip, restitution or friction values are outside supported bounds.";save.disabled=false;return;}
   const propInteractions=priorGrip?priorPropInteractions.map(item=>item===priorGrip?{...item,gripOffset:[Number(gripFields.x.value),Number(gripFields.y.value),Number(gripFields.z.value)],gripRotation:[Number(gripFields.rx.value),Number(gripFields.ry.value),Number(gripFields.rz.value)].map(value=>value*Math.PI/180),restitution:Number(physicsFields.restitution.value),friction:Number(physicsFields.friction.value)}:item):priorPropInteractions;
   const renderFx={...priorRenderFx,motionBlur:renderFxFields.motionBlur.checked,motionBlurShutter:Number(renderFxFields.motionBlurShutter.value),useHdri:renderFxFields.useHdri.checked,hdriPath:renderFxFields.hdriPath.value.trim(),hdriStrength:Number(renderFxFields.hdriStrength.value),hdriRotation:Number(renderFxFields.hdriRotation.value),softShadowScale:Number(renderFxFields.softShadowScale.value),materialDetail:{...(priorRenderFx.materialDetail||{}),scale:Number(renderFxFields.materialScale.value),normalStrength:Number(renderFxFields.normalStrength.value),roughnessVariation:Number(renderFxFields.roughnessVariation.value),normalMapPath:renderFxFields.normalMapPath.value.trim(),normalMapStrength:Number(renderFxFields.normalMapStrength.value),roughnessMapPath:renderFxFields.roughnessMapPath.value.trim()},renderQuality:{...(priorRenderFx.renderQuality||{}),samples:Number(renderFxFields.cyclesSamples.value),denoise:renderFxFields.cyclesDenoise.checked,adaptiveSampling:renderFxFields.cyclesAdaptive.checked,noiseThreshold:Number(renderFxFields.cyclesThreshold.value)},ambientOcclusion:{...(priorRenderFx.ambientOcclusion||{}),strength:Number(renderFxFields.aoStrength.value),distance:Number(renderFxFields.aoDistance.value)},particles:{...(priorRenderFx.particles||{}),count:Number(renderFxFields.particleCount.value),speed:Number(renderFxFields.particleSpeed.value),wind:Number(renderFxFields.particleWind.value),drag:Number(renderFxFields.particleDrag.value),restitution:Number(renderFxFields.particleBounce.value)},terrain:{...(priorRenderFx.terrain||{}),enabled:renderFxFields.terrain.checked,strength:Number(renderFxFields.terrainStrength.value),scale:Number(renderFxFields.terrainScale.value),detail:Number(renderFxFields.terrainDetail.value),ridged:renderFxFields.terrainRidged.checked},volumetricDensity:Number(renderFxFields.volumetricDensity.value),volumetricAnisotropy:Number(renderFxFields.volumetricAnisotropy.value),volumetricEmission:Number(renderFxFields.volumetricEmission.value),suspension:{...(priorRenderFx.suspension||{}),enabled:renderFxFields.suspension.checked,stiffness:Number(renderFxFields.suspensionStiffness.value),damping:Number(renderFxFields.suspensionDamping.value),wheelBase:Number(renderFxFields.suspensionWheelBase.value),trackWidth:Number(renderFxFields.suspensionTrackWidth.value),travel:Number(renderFxFields.suspensionTravel.value)},colorGrade:{...(priorRenderFx.colorGrade||{}),exposure:Number(renderFxFields.gradeExposure.value),gamma:Number(renderFxFields.gradeGamma.value),look:renderFxFields.gradeLook.value}};
   if(![renderFx.motionBlurShutter,renderFx.materialDetail.scale,renderFx.materialDetail.normalStrength,renderFx.materialDetail.roughnessVariation,renderFx.renderQuality.samples,renderFx.renderQuality.noiseThreshold,renderFx.hdriStrength,renderFx.hdriRotation,renderFx.softShadowScale,renderFx.ambientOcclusion.strength,renderFx.ambientOcclusion.distance,renderFx.particles.count,renderFx.particles.speed,renderFx.particles.wind,renderFx.particles.drag,renderFx.particles.restitution,renderFx.suspension.wheelBase,renderFx.suspension.trackWidth,renderFx.suspension.travel,renderFx.terrain.strength,renderFx.terrain.scale,renderFx.terrain.detail,renderFx.volumetricDensity,renderFx.volumetricAnisotropy,renderFx.volumetricEmission,renderFx.suspension.stiffness,renderFx.suspension.damping,renderFx.colorGrade.exposure,renderFx.colorGrade.gamma].every(Number.isFinite)||renderFx.motionBlurShutter<0||renderFx.motionBlurShutter>1||renderFx.materialDetail.scale<0.25||renderFx.materialDetail.scale>3||renderFx.materialDetail.normalStrength<0||renderFx.materialDetail.normalStrength>2||renderFx.materialDetail.roughnessVariation<0||renderFx.materialDetail.roughnessVariation>0.5||renderFx.renderQuality.samples<12||renderFx.renderQuality.samples>128||renderFx.renderQuality.noiseThreshold<0.005||renderFx.renderQuality.noiseThreshold>0.1||renderFx.hdriStrength<0||renderFx.hdriStrength>5||renderFx.hdriRotation < -360||renderFx.hdriRotation>360||renderFx.softShadowScale<0.25||renderFx.softShadowScale>3||renderFx.ambientOcclusion.strength<0||renderFx.ambientOcclusion.strength>0.65||renderFx.ambientOcclusion.distance<0.02||renderFx.ambientOcclusion.distance>2||renderFx.particles.count<4||renderFx.particles.count>100||renderFx.particles.speed<0.1||renderFx.particles.speed>4||renderFx.particles.wind < -2||renderFx.particles.wind>2||renderFx.particles.drag<0||renderFx.particles.drag>3||renderFx.particles.restitution<0||renderFx.particles.restitution>0.9||renderFx.terrain.strength<0||renderFx.terrain.strength>1.5||renderFx.terrain.scale<0.15||renderFx.terrain.scale>8||renderFx.terrain.detail<0||renderFx.terrain.detail>6||!Number.isInteger(renderFx.terrain.detail)||renderFx.volumetricDensity<0||renderFx.volumetricDensity>0.08||renderFx.volumetricAnisotropy < -0.8||renderFx.volumetricAnisotropy>0.8||renderFx.volumetricEmission<0||renderFx.volumetricEmission>2||renderFx.suspension.stiffness<4||renderFx.suspension.stiffness>80||renderFx.suspension.damping<0.2||renderFx.suspension.damping>18||renderFx.suspension.wheelBase<1.2||renderFx.suspension.wheelBase>4||renderFx.suspension.trackWidth<0.8||renderFx.suspension.trackWidth>2.5||renderFx.suspension.travel<0.04||renderFx.suspension.travel>0.35||renderFx.colorGrade.exposure < -3||renderFx.colorGrade.exposure>3||renderFx.colorGrade.gamma<0.8||renderFx.colorGrade.gamma>1.2){jobStatus.textContent='Cinematic render FX values are outside supported bounds.';save.disabled=false;return;}
   const patch={narrationText:narration.value.trim(),onScreenText:caption.value.trim(),durationSeconds:seconds,characterAction:action.value,characterExpression:expression.value,cameraCues,cameraPathCues,leadGazeTarget:leadGazeTarget.value,propInteractions,renderFx,armTargets:ikEnabled.checked?[{actorId:handActor.value,hand:ikHand.value,startSeconds:0,endSeconds:seconds,blendSeconds:0.2,targetX:Number(ikX.value),targetZ:Number(ikZ.value),poleX:Number(ikPoleX.value),poleZ:Number(ikPoleZ.value)}]:[],legTargets:legIkEnabled.checked?[{actorId:handActor.value,leg:legIkSide.value,startSeconds:0,endSeconds:seconds,blendSeconds:0.2,targetY:Number(legIkY.value),targetZ:Number(legIkZ.value),poleY:Number(legPoleY.value),poleZ:Number(legPoleZ.value)}]:[],rigProfile:rig.value,lookPreset:lighting.value,particleEffect:particles.value,handCues:[{actorId:handActor.value,hand:"left",pose:leftHand.value,startSeconds:0,endSeconds:seconds,blendSeconds:0.18},{actorId:handActor.value,hand:"right",pose:rightHand.value,startSeconds:0,endSeconds:seconds,blendSeconds:0.18}].filter(cue=>cue.pose!=="auto").filter(cue=>!(customFingerToggle.checked&&cue.hand===fingerHand.value)).concat(customFingerToggle.checked?[{actorId:handActor.value,hand:fingerHand.value,pose:"open",startSeconds:0,endSeconds:seconds,blendSeconds:0.18,fingerCurls:fingerSliders.map(slider=>Number(slider.value))}]:[])};
   try{
    const result=await callStudioTool('revise_video_scene',{jobId:activeJobId,sceneNumber:scene.sceneNumber,patch,...(instructions.value.trim()?{instructions:instructions.value.trim()}:{})});
    Object.assign(scene,{narration:patch.narrationText,onScreenText:patch.onScreenText,durationSeconds:seconds,characterAction:patch.characterAction,characterExpression:patch.characterExpression,leadGazeTarget:patch.leadGazeTarget,cameraPathCues:patch.cameraPathCues,renderFx:patch.renderFx,armTargets:patch.armTargets,legTargets:patch.legTargets});
    heading.textContent='Scene '+scene.sceneNumber+' · '+seconds+' sec · revision '+(result.revision||'queued');
    jobStatus.textContent='Scene '+scene.sceneNumber+' revision queued. Refresh render status when it finishes.';
   }catch(error){jobStatus.textContent=error instanceof Error?error.message:'Could not save this scene revision.';save.disabled=false;}
  });
  card.append(save);list.append(card);
 }
 for(const button of list.querySelectorAll('button'))button.disabled=!editable;
}
async function waitForInitialPreview(jobId){
 for(let attempt=0;attempt<90;attempt++){
  const status=await callStudioTool('get_video_render_status',{jobId});
  if(status.status==='preview_ready')return status;
  if(status.status==='failed')throw new Error('Initial private render failed: '+(status.error||'renderer error'));
  jobStatus.textContent='Initial animation render is running · '+status.status+' · waiting before adding voice…';
  await new Promise(resolve=>setTimeout(resolve,10000));
 }
 throw new Error('Initial render is still running. Use Refresh render status, then continue voice work from Claude with this job ID: '+jobId);
}
async function pollQueuedVoice(jobId,sceneNumber,characterId){
 for(let attempt=0;attempt<225;attempt++){
  const status=await callStudioTool('get_video_scene_voice_status',{jobId,sceneNumber,...(characterId?{characterId}:{})});
  if(status.status==='completed')return status;
  if(status.status==='failed')throw new Error('Self-hosted speech failed for scene '+sceneNumber+'.');
  jobStatus.textContent='Self-hosted speech is '+status.status+' · scene '+sceneNumber+(characterId?' · speaker '+characterId:'')+' · check '+(attempt+1)+'/225…';
  await new Promise(resolve=>setTimeout(resolve,8000));
 }
 throw new Error('Speech is still processing. Your queued job is preserved; tap Resume voice processing to continue without submitting a duplicate.');
}
async function addSelfHostedVoice(created,language,style,mithiVoice,provider,edgeTtsVoice){
 const scenes=created.scenePlan&&Array.isArray(created.scenePlan.scenes)?created.scenePlan.scenes:[];
 if(!scenes.length)throw new Error('Storyboard scenes were not returned; cannot attach self-hosted voice.');
 await waitForInitialPreview(created.jobId);
 for(let index=0;index<scenes.length;index++){
  const scene=scenes[index],cast=Array.isArray(scene.sceneCast)?scene.sceneCast:[];
  const speakers=cast.filter(actor=>typeof actor.dialogue==='string'&&actor.dialogue.trim()).sort((a,b)=>(Number(a.dialogueStartSeconds)||0)-(Number(b.dialogueStartSeconds)||0));
  const dialogueText=speakers.map(actor=>actor.dialogue.trim()).join(' ').replace(/\\s+/g,' ').trim();
  const narration=String(scene.narration||'').replace(/\\s+/g,' ').trim();
  const speakerDialogueMatches=!!speakers.length&&dialogueText===narration;
  const submitAndWait=async(characterId,text,startSeconds)=>{
   const marker='studio_voice_done:'+created.jobId+':'+scene.sceneNumber+':'+(characterId||'narration');
   if(sessionStorage.getItem(marker)==='1')return {status:'completed',resumed:true};
   const args={jobId:created.jobId,sceneNumber:scene.sceneNumber,language,style,...(characterId?{characterId,startSeconds}:{text})};
   try{
    const queued=await callStudioTool('submit_video_scene_voice',args);
    if(queued.status!=='queued')throw new Error('Speech queue did not accept scene '+scene.sceneNumber+'.');
   }catch(error){
    if(!(error instanceof Error)||!error.message.toLowerCase().includes('already pending'))throw error;
   }
   const completed=await pollQueuedVoice(created.jobId,scene.sceneNumber,characterId);
   sessionStorage.setItem(marker,'1');
   return completed;
  };
  if(provider==='mithi'||provider==='edge-tts'){
   const providerArgs=provider==='edge-tts'?{ttsProvider:'edge-tts',edgeTtsVoice}: {};
   if(speakerDialogueMatches){
    for(const actor of speakers)await callStudioTool('synthesize_video_scene_voice',{jobId:created.jobId,sceneNumber:scene.sceneNumber,language,style,mithiVoice,...providerArgs,characterId:actor.id,startSeconds:Number(actor.dialogueStartSeconds)||0});
    await callStudioTool('mix_video_scene_dialogue',{jobId:created.jobId,sceneNumber:scene.sceneNumber});
    for(const actor of speakers)await callStudioTool('align_video_scene_lipsync',{jobId:created.jobId,sceneNumber:scene.sceneNumber,characterId:actor.id,language});
   }else{
    await callStudioTool('synthesize_video_scene_voice',{jobId:created.jobId,sceneNumber:scene.sceneNumber,language,style,mithiVoice,...providerArgs,text:narration});
   }
  }else if(speakerDialogueMatches){
   for(const actor of speakers)await submitAndWait(actor.id,undefined,Number(actor.dialogueStartSeconds)||0);
   await callStudioTool('mix_video_scene_dialogue',{jobId:created.jobId,sceneNumber:scene.sceneNumber});
   for(const actor of speakers)await callStudioTool('align_video_scene_lipsync',{jobId:created.jobId,sceneNumber:scene.sceneNumber,characterId:actor.id,language});
  }else{
   await submitAndWait(undefined,narration,0);
  }
  jobStatus.textContent='Speech processed · scene '+(index+1)+' of '+scenes.length+'…';
 }
 await callStudioTool('revise_video_scene',{jobId:created.jobId,sceneNumber:scenes[0].sceneNumber,patch:{}});
 jobStatus.textContent='Self-hosted voice and eligible speaker lip-sync are attached. Audio-backed private re-render queued; refresh status to view it.';
}
createJobButton.addEventListener('click',async()=>{
 if(!studioAccessToken){jobStatus.textContent='Connect Google / YouTube before generating a video.';return;}
 const script=document.getElementById('topic').value.trim();
 if(script.length<20||script.length>20000){jobStatus.textContent='Script must be between 20 and 20,000 characters.';return;}
 const topic=script.split(/[.!?\n]/)[0].trim().slice(0,300)||script.slice(0,300);
 const referenceFile=document.getElementById('reference-image').files?.[0];
 if(referenceFile&&(referenceFile.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(referenceFile.type))){jobStatus.textContent='Reference image must be PNG, JPEG or WebP and no larger than 5 MiB.';return;}
 const language=document.getElementById('language').value;
 createJobButton.disabled=true;jobStatus.textContent='Researching the subject, planning your script and character, then rendering the private animation. This may take several minutes…';
 try{
  const duration=document.getElementById('duration').value;
  const durationMinutes=({'15 seconds':0.25,'30 seconds':0.5,'1 minute':1,'3 minutes':3})[duration];
  const title=script.split(/[.!?\n]/)[0].replace(/\s+/g,' ').slice(0,100)||'Klassyfic Story';
  const referenceImageDataUrl=referenceFile?await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read reference image.'));reader.readAsDataURL(referenceFile);}):undefined;
  const created=await callStudioTool('create_topic_video_private_preview',{
   topic,script,title,referenceImageDataUrl,research:true,language,durationMinutes,audience:'General audience',
   aspectRatio:document.getElementById('ratio').value,
   outputResolution:document.getElementById('resolution').value,
   frameRate:document.getElementById('fps').value,
   renderRuntime:document.getElementById('renderRuntime').value,
   characterEngine:document.getElementById('characterEngine').value,
   transitionStyle:document.getElementById('transitions').value==='automatic'?'cut':document.getElementById('transitions').value,
   cameraMovement:document.getElementById('camera').value,
   motionIntensity:document.getElementById('motion').value,
   subtitlesEnabled:document.getElementById('subtitles').value==='on',
   backgroundMusic:document.getElementById('music').value==='none'?'none':'instrumental',
   tone:document.getElementById('style').value+' animation. Keep the same character design across all scenes.',
   creativeInstructions:[document.getElementById('creative-instructions').value.trim(),
    'Studio production preferences (honour only where supported; never claim unsupported capabilities): '+JSON.stringify({resolution:document.getElementById('resolution').value,fps:Number(document.getElementById('fps').value),renderRuntime:document.getElementById('renderRuntime').value,characterEngine:document.getElementById('characterEngine').value,camera:document.getElementById('camera').value,transitions:document.getElementById('transitions').value,motion:document.getElementById('motion').value,subtitles:document.getElementById('subtitles').value,music:document.getElementById('music').value,visualStyle:document.getElementById('style').value})].filter(Boolean).join('\n'),
   characterName:document.getElementById('character').value.trim()||'Create a character that fits the supplied script and reference.',
   ...(document.getElementById('saved-character').value?{savedCharacterId:document.getElementById('saved-character').value}:{}),
  });
  if(!created.jobId)throw new Error('Animation workflow returned no job ID.');
  activeJobId=created.jobId;
  refreshJobButton.style.display='block';
  renderSceneEditor(created.scenePlan,false);
  if(document.getElementById('voice').value==='self-hosted'){
   jobStatus.textContent='Initial private animation queued. Waiting for it to finish before adding self-hosted speech…';
   voiceResumeContext={created,language,style:document.getElementById('voice-style').value,mithiVoice:document.getElementById('mithi-voice').value,provider:document.getElementById('tts-provider').value,edgeTtsVoice:document.getElementById('edge-tts-voice').value};
   await addSelfHostedVoice(created,voiceResumeContext.language,voiceResumeContext.style,voiceResumeContext.mithiVoice,voiceResumeContext.provider,voiceResumeContext.edgeTtsVoice);
   resumeVoiceButton.style.display='none';voiceResumeContext=null;
  }else{
   jobStatus.textContent='Animation job queued · '+created.jobId+'\nStage: '+created.stage+' · Status: '+created.status+'\nAI-planned scenes · reusable character rig · local frame-by-frame animation · Private preview only.';
  }
 }catch(error){const message=error instanceof Error?error.message:'Could not start animation workflow.';jobStatus.textContent=message+(activeJobId?'\nCurrent private job ID: '+activeJobId+'.':'');if(voiceResumeContext&&(voiceResumeContext.provider==='indic-parler'||voiceResumeContext.provider==='edge-tts')&&(message.includes('Resume voice processing')||message.includes('Initial render is still running')))resumeVoiceButton.style.display='block';}
 finally{createJobButton.disabled=false;}
});
resumeVoiceButton.addEventListener('click',async()=>{
 if(!voiceResumeContext)return;
 resumeVoiceButton.disabled=true;jobStatus.textContent='Resuming queued speech…';
 try{
  const ctx=voiceResumeContext;
  await addSelfHostedVoice(ctx.created,ctx.language,ctx.style,ctx.mithiVoice,ctx.provider,ctx.edgeTtsVoice);
  resumeVoiceButton.style.display='none';voiceResumeContext=null;
 }catch(error){jobStatus.textContent=error instanceof Error?error.message:'Could not resume speech processing.';if(jobStatus.textContent.includes('Resume voice processing')||jobStatus.textContent.includes('Initial render is still running'))resumeVoiceButton.style.display='block';}
 finally{resumeVoiceButton.disabled=false;}
});
refreshJobButton.addEventListener('click',async()=>{
 if(!activeJobId)return;
 refreshJobButton.disabled=true;jobStatus.textContent='Checking render status…';
 try{
  const status=await callStudioTool('get_video_render_status',{jobId:activeJobId});
  jobStatus.textContent='Animation job · '+status.jobId+'\nStage: '+status.stage+' · Status: '+status.status+'\nScenes: '+(status.sceneCount??'—')+' · Duration: '+(status.durationSeconds??'—')+'s';
  if(status.status==='preview_ready'){
   const link=await callStudioTool('create_video_preview_link',{jobId:activeJobId});
   const video=document.getElementById('video-preview');
   if(typeof link.url!=='string')throw new Error('Preview link was not returned.');
   video.src=link.url;video.style.display='block';
   const download=document.getElementById('download-preview');download.href=link.url;download.style.display='inline-block';
   jobStatus.textContent+='\nPrivate MP4 preview is ready. No YouTube upload or publishing occurred.';
   for(const button of document.querySelectorAll('#scene-list button'))button.disabled=false;
  }
 }catch(error){jobStatus.textContent=error instanceof Error?error.message:'Could not refresh render status.';}
 finally{refreshJobButton.disabled=false;}
});
form.addEventListener('submit',event=>{
 event.preventDefault();
 const topic=document.getElementById('topic').value.trim();
 if(!topic)return;
 const data={
  Script:topic,
  Topic:topic,
  Style:document.getElementById('style').value,
  Resolution:document.getElementById('resolution').value,
  FPS:document.getElementById('fps').value,
  Camera:document.getElementById('camera').value,
  Transitions:document.getElementById('transitions').value,
  Motion:document.getElementById('motion').value,
  Subtitles:document.getElementById('subtitles').value,
  Music:document.getElementById('music').value,
  Language:document.getElementById('language').value,
  Duration:document.getElementById('duration').value,
  Format:document.getElementById('ratio').value,
  Audio:document.getElementById('voice').value,
  VoiceStyle:document.getElementById('voice-style').value,
  CreativeInstructions:document.getElementById('creative-instructions').value.trim()||'Not specified',
  ReferenceImage:document.getElementById('reference-image').files?.[0]?.name||'Not provided',
  Character:document.getElementById('character').value.trim()||'Not specified'
 };
 const summary=Object.entries(data).map(([key,value])=>key+': '+value).join('\n');
 document.getElementById('preview-title').textContent=data.Character==='Not specified'?'Brief ready to review':data.Character;
 document.getElementById('preview-copy').textContent=data.Style+' · '+data.Duration+' · '+data.Format;
 const output=document.getElementById('summary');
 output.textContent=summary;
 output.style.display='block';
 jobControls.style.display='block';
 jobStatus.textContent=studioAccessToken?'Ready to create a private workflow record.':'Connect Google / YouTube to create a private workflow record.';
 createJobButton.disabled=!studioAccessToken;
});
</script></body></html>`;

export function renderStudioPage(request: Request): Response {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": "default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405, headers: { ...headers, Allow: "GET" } });
  }
  return new Response(STUDIO_HTML, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...headers,
    },
  });
}

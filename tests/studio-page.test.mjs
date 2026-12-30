import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { renderStudioPage } from "../src/studio-page.ts";

test("Studio page serves a no-store HTML brief preview on GET", async () => {
  const response = renderStudioPage(new Request("https://example.test/studio"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/html; charset=utf-8/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
  assert.match(response.headers.get("content-security-policy") ?? "", /connect-src 'self'/);
  const html = await response.text();
  assert.match(html, /Klassyfic Studio/);
  assert.match(html, /Preview video brief/);
  assert.match(html, /Your complete script \/ instructions/);
  assert.match(html, /reference-image/);
  assert.match(html, /saved-character/);
  assert.match(html, /list_animation_characters/);
  assert.match(html, /loadSavedCharacters/);
  assert.match(html, /savedCharacterId/);
  assert.match(html, /scene-editor/);
  assert.match(html, /renderSceneEditor/);
  assert.match(html, /Save scene revision/);
  assert.match(html, /Natural-language revision/);
  assert.match(html, /Soundscape · music \/ ambience \/ SFX/);
  assert.match(html, /mix_video_scene_soundscape/);
  assert.match(html, /audioFileToBase64/);
  assert.match(html, /Restore dialogue-only audio/);
  assert.match(html, /instructions:instructions.value.trim/);
  assert.match(html, /characterAction/);
  assert.match(html, /characterExpression/);
  assert.match(html, /Cinematic camera shot/);
  assert.match(html, /Camera focus character/);
  assert.match(html, /Lead character eye focus/);
  assert.match(html, /Follow active speaker/);
  assert.match(html, /leadGazeTarget:leadGazeTarget\.value/);
  assert.match(html, /Additional camera shots · up to 8 total/);
  assert.match(html, /fadeInSeconds/);
  assert.match(html, /fadeOutSeconds/);
  assert.match(html, /required for fade-out/);
  assert.match(html, /long-limbed/);
  assert.match(html, /miniature/);
  assert.match(html, /athletic/);
  assert.match(html, /Add camera shot/);
  assert.match(html, /Add camera waypoint/);
  assert.match(html, /2–12 camera waypoints/);
  assert.match(html, /pathWaypointRows\.map/);
  assert.match(html, /cameraShotRows/);
  assert.match(html, /cameraSegments/);
  assert.match(html, /cameraStarts/);
  assert.match(html, /targetSelect/);
  assert.match(html, /targetActorId:item.targetActorId/);
  assert.match(html, /Reusable 3D character rig/);
  assert.match(html, /3D lighting preset/);
  assert.match(html, /3D particle effect/);
  assert.match(html, /Gesture character/);
  assert.match(html, /Left hand gesture/);
  assert.match(html, /Right hand gesture/);
  assert.match(html, /Custom finger curl/);
  assert.match(html, /fingerCurls/);
  assert.match(html, /cameraCues/);
  assert.match(html, /creative-instructions/);
  assert.match(html, /maximum 5 MiB/);
  assert.match(html, /research:true/);
  assert.match(html, /referenceImageDataUrl/);
  assert.match(html, /Connect Google \/ YouTube/);
  assert.match(html, /code_challenge_method/);
  assert.match(html, /studio_oauth_verifier/);
  assert.match(html, /token_endpoint_auth_method/);
  assert.match(html, /2D Illustrated/);
  assert.match(html, /configured AI endpoint/);
  assert.match(html, /Local instrumental only/);
  assert.match(html, /Local \/ Edge speech \+ lip-sync/);
  assert.match(html, /addSelfHostedVoice/);
  assert.match(html, /tts-provider/);
  assert.match(html, /Microsoft Edge TTS/);
  assert.match(html, /edge-tts-voice/);
  assert.match(html, /mr-IN-AarohiNeural/);
  assert.match(html, /ttsProvider/);
  assert.match(html, /Indic Parler · asynchronous self-hosted/);
  assert.match(html, /submit_video_scene_voice/);
  assert.match(html, /get_video_scene_voice_status/);
  assert.match(html, /pollQueuedVoice/);
  assert.match(html, /studio_voice_done:/);
  assert.match(html, /Resume voice processing/);
  assert.doesNotMatch(html, /continue voice\/lip-sync steps from Claude/);
  assert.match(html, /synthesize_video_scene_voice/);
  assert.match(html, /mix_video_scene_dialogue/);
  assert.match(html, /align_video_scene_lipsync/);
  assert.match(html, /revise_video_scene/);
  assert.match(html, /Generate private animated video/);
  assert.doesNotMatch(html, /I approve the configured AI script, image, voice and AI-motion provider charges/);
  assert.match(html, /Refresh render status/);
  assert.match(html, /create_topic_video_private_preview/);
  assert.match(html, /get_video_render_status/);
  assert.match(html, /create_video_preview_link/);
  assert.match(html, /Mcp-Session-Id/);
  assert.match(html, /mcpInitialized/);
  assert.doesNotMatch(html, /localStorage/);
  const script = html.split("<script>")[1]?.split("</script>")[0];
  assert.ok(script, "Studio script exists");
  assert.doesNotThrow(() => new vm.Script(script), "Studio browser script parses");
});

test("Studio page rejects non-GET methods", async () => {
  const response = renderStudioPage(new Request("https://example.test/studio", { method: "POST" }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
  assert.equal(await response.text(), "Method not allowed");
});

test("Studio arm IK editor exposes elbow pole position controls", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts", import.meta.url), "utf8");
  assert.match(source, /IK elbow pole X/);
  assert.match(source, /IK elbow pole height/);
  assert.match(source, /poleX:Number\(ikPoleX.value\)/);
  assert.match(source, /poleZ:Number\(ikPoleZ.value\)/);
});

test("Studio prop grip editor exposes bounded palm-local offset and rotation controls", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts", import.meta.url), "utf8");
  assert.match(source, /3D prop contact · palm alignment/);
  assert.match(source, /Grip offset X/);
  assert.match(source, /Grip offset Y/);
  assert.match(source, /Grip offset Z/);
  assert.match(source, /Grip rotation X°/);
  assert.match(source, /gripOffset:\[Number\(gripFields\.x\.value\)/);
  assert.match(source, /gripRotation:\[Number\(gripFields\.rx\.value\)/);
  assert.match(source, /value\*Math\.PI\/180/);
});


test("Studio soundscape editor validates fade-in against an explicitly configured track duration", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts", import.meta.url), "utf8");
  assert.match(source, /fade-in cannot exceed the configured track duration/);
});


test("Studio exposes editable two-bone leg IK foot targets", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts",import.meta.url),"utf8");
 assert.match(source,/Advanced leg IK · planted foot target/);
 assert.match(source,/legTargets:legIkEnabled\.checked/);
 assert.match(source,/Knee pole depth/);
});


test("Studio camera path editor exposes bounded start and end timing", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts",import.meta.url),"utf8");
 assert.match(source,/Path start \(sec\)/);
 assert.match(source,/Path end \(sec\)/);
 assert.match(source,/Camera path start\/end times must fit inside the scene duration/);
});


test("Studio preserves edited camera and IK cue state after a successful scene revision", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts",import.meta.url),"utf8");
 assert.match(source,/cameraPathCues:patch\.cameraPathCues/);\n assert.match(source,/armTargets:patch\.armTargets/);\n assert.match(source,/legTargets:patch\.legTargets/);
});


test("Studio retains later camera path cues when editing the first path", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts",import.meta.url),"utf8");
 assert.match(source,/priorCameraPaths\.slice\(\)/);
});


test("Studio validates all camera path position, focus and zoom coordinates", async () => {
 const source=await (await import("node:fs/promises")).readFile(new URL("../src/studio-page.ts",import.meta.url),"utf8");
 assert.match(source,/point\.targetX < -20/);
 assert.match(source,/point\.targetY < -20/);
 assert.match(source,/point\.targetZ > 20/);
 assert.match(source,/point\.zoom > 1\.6/);
});


test("Studio exposes bounded advanced dialogue ducking controls", async () => {
  const source = await readFile(new URL("../src/studio-page.ts", import.meta.url), "utf8");
  assert.match(source, /Advanced dialogue ducking/);
  assert.match(source, /duckingControls\[key\]=input/);
  assert.match(source, /duckingSettings/);
  assert.match(source, /Dialogue ducking controls are outside supported bounds/);
});


test("Studio exposes bounded prop restitution and ground-friction controls", async () => {
  const source = await readFile(new URL("../src/studio-page.ts", import.meta.url), "utf8");
  assert.match(source, /Ground bounce/);
  assert.match(source, /Ground friction/);
  assert.match(source, /propPhysicsValid/);
  assert.match(source, /restitution:Number\(physicsFields\.restitution\.value\)/);
});


test("Studio supports selecting, creating and deleting multiple camera paths", async () => {
  const response = renderStudioPage(new Request("https://example.test/studio"));
  const html = await response.text();
  assert.match(html, /New camera path/);
  assert.match(html, /Delete selected path/);
  assert.match(html, /refreshPathOptions/);
  assert.match(html, /priorCameraPaths\.forEach/);
  assert.match(html, /cameraPathCues\[selectedPathIndex\]=editedPath/);
  assert.match(html, /cameraPathCues\.splice\(selectedPathIndex,1\)/);
  assert.match(html, /maximum of 12 camera paths is supported/);
});


test("Studio exposes bounded cinematic render, terrain, atmosphere and suspension controls", async () => {
 const source=await readFile(new URL("../src/studio-page.ts",import.meta.url),"utf8");
 assert.match(source,/Cinematic rendering · terrain · atmosphere · suspension/);
 assert.match(source,/Enable cinematic motion blur/);
 assert.match(source,/Enable procedural terrain deformation/);
 assert.match(source,/Volumetric fog density/);
 assert.match(source,/Enable spring-damper vehicle suspension simulation/);
 assert.match(source,/const renderFx=\{\.\.\.priorRenderFx/);
 assert.match(source,/Cinematic render FX values are outside supported bounds/);
 assert.match(source,/renderFx:patch\.renderFx/);
});


test('3D Studio exposes HDRI, soft-shadow and cinematic grade controls', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Use mounted HDRI environment/);
  assert.match(source, /HDRI environment strength/);
  assert.match(source, /Soft shadow size multiplier/);
  assert.match(source, /Cinematic color grade look/);
  assert.match(source, /Motion blur shutter angle/);
  assert.match(source, /Suspension wheelbase/);
  assert.match(source, /Suspension track width/);
  assert.match(source, /Suspension travel/);
  assert.match(source, /useHdri:renderFxFields\.useHdri\.checked/);
});


test('Studio exposes bounded ambient-occlusion and particle simulation controls', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Ambient occlusion strength/);
  assert.match(source, /Ambient occlusion distance/);
  assert.match(source, /Particle count/);
  assert.match(source, /Particle speed/);
  assert.match(source, /Particle wind/);
  assert.match(source, /ambientOcclusion:\{/);
  assert.match(source, /particles:\{/);
});


test('Studio exposes configurable Cycles quality settings', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Cycles render samples/);
  assert.match(source, /Enable Cycles denoising/);
  assert.match(source, /Enable adaptive sampling/);
  assert.match(source, /Adaptive noise threshold/);
  assert.match(source, /renderQuality:\{/);
});


test('Studio exposes procedural normal and roughness texture controls', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Procedural material texture scale/);
  assert.match(source, /Procedural normal intensity/);
  assert.match(source, /Roughness texture variation/);
  assert.match(source, /materialDetail:\{/);
});


test('Studio exposes particle drag and ground restitution controls', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Particle air drag/);
  assert.match(source, /Particle ground restitution/);
  assert.match(source, /restitution:Number\(renderFxFields\.particleBounce\.value\)/);
});


test('Studio exposes volumetric scattering and glow controls', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Volumetric light scattering/);
  assert.match(source, /Volumetric glow/);
  assert.match(source, /volumetricAnisotropy:Number/);
});


test('Studio exposes mounted bitmap normal and roughness map paths', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Tangent-space normal map path/);
  assert.match(source, /Bitmap roughness map path/);
  assert.match(source, /normalMapPath:renderFxFields\.normalMapPath\.value\.trim\(\)/);
  assert.match(source, /roughnessMapPath:renderFxFields\.roughnessMapPath\.value\.trim\(\)/);
});


test('Studio exposes bounded HDRI environment rotation', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /HDRI environment rotation \(degrees\)/);
  assert.match(source, /hdriRotation:Number\(renderFxFields\.hdriRotation\.value\)/);
  assert.match(source, /renderFx\.hdriRotation < -360/);
});


test('Studio bitmap map path hint points into the configured mounted asset root', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /input\.placeholder='\/data\/assets\/texture\.png'/);
});


test('Studio exposes a mounted HDRI asset path and persists it into render FX', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /Mounted HDRI image path/);
  assert.match(source, /hdriPath:renderFxFields\.hdriPath\.value\.trim\(\)/);
});


test('Studio exposes and validates multi-octave terrain detail controls', async () => {
  const source = await readFile(new URL('../src/studio-page.ts', import.meta.url), 'utf8');
  assert.match(source, /terrainDetail/);
  assert.match(source, /terrainRidged/);
  assert.match(source, /ridged:renderFxFields\.terrainRidged\.checked/);
  assert.match(source, /renderFx\.terrain\.detail>6/);
});

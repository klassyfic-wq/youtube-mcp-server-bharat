import http from "node:http";
import { generateVertexImage, synthesizeCloudSpeech } from "./google-media.mjs";
import { buildSceneJoinArgs, buildSceneVideoFilter } from "./video-effects.mjs";
import { buildProgrammaticAudioArgs, buildProgrammaticAudioMixArgs, buildProgrammaticVideoArgs, buildSilentAudioArgs, programmaticAudioFilename, programmaticFontFamily, resolveCaptionLanguage, resolveProgrammaticTheme } from "./programmatic-animation.mjs";
import { buildFrameSequenceVideoArgs, mapWithConcurrency } from "./frame-render-utils.mjs";
import { buildGenericCharacterFrames, validateCharacterSpec } from "./generic-character.mjs";
import { buildMultiCharacterFrames, validateMultiCharacterScene } from "./multi-character-scene.mjs";
import { createShortsPreview, readShortsPreview } from "./shorts-preview.mjs";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile, stat, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { encodeRenderManifest, decodeRenderManifest } from "./render-job-manifest.mjs";
import { reconcileCloudRunResult } from "./cloud-run-reconcile.mjs";
import { generateImageToVideo, imageToVideoPrompt, isAiMotionProviderUnavailable, resolveAiMotionPolicy } from "./ai-motion.mjs";
import { resolveGoogleFlowAssetPath } from "./google-flow-assets.mjs";
import { saveCharacter, listCharacters, getCharacter, deleteCharacter, listCharacterVersions, getCharacterVersion } from "./character-library.mjs";
import { cloudRunIdentityToken, synthesizeLocalSpeech, submitIndicParlerSpeech, getIndicParlerSpeechStatus } from "./local-tts.mjs";
import { mixDialogueTracks, mixSoundscapeTracks } from "./audio-mix.mjs";
import { createLipSyncCues } from "./lip-sync.mjs";
import { renderHyperframesTimeline } from "./hyperframes.mjs";
import { resolveRenderConfig } from "./render-config.mjs";
import { renderBlenderScene } from "./blender-render.mjs";
import { inspectMediaFile } from "./media-qa.mjs";

const PORT = Number(process.env.PORT || 8787);
const SECRET = process.env.RENDERER_SHARED_SECRET;
const DATA_DIR = process.env.RENDERER_DATA_DIR || "/data";
const ALLOWED_HOSTS = new Set((process.env.ASSET_HOST_ALLOWLIST || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean));
const jobs = new Map();
const jobLocks = new Map();
const JOBS_DIR = path.join(DATA_DIR, "jobs");
const CLOUD_RUN_PROJECT = process.env.CLOUD_RUN_PROJECT;
const CLOUD_RUN_LOCATION = process.env.CLOUD_RUN_LOCATION;
const RENDERER_JOB_NAME = process.env.RENDERER_JOB_NAME;
const CLOUD_RUN_JOBS_MODE = process.env.RENDER_EXECUTION_MODE === "cloud-run-jobs";
const AI_MOTION_ENABLED = process.env.RENDER_AI_MOTION_ENABLED === "true";
const AI_MOTION_BUCKET = process.env.RENDERER_MEDIA_BUCKET;
const AI_MOTION_MAX_SCENES = Number(process.env.RENDER_AI_MOTION_MAX_SCENES || 3);
const AI_MOTION_SCENE_WAIT_MS = 12 * 60 * 1000;

async function googleAccessToken() {
  const response = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {
    headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Google metadata token request failed: HTTP ${response.status}`);
  const data = await response.json();
  if (typeof data.access_token !== "string") throw new Error("Google metadata did not return an access token.");
  return data.access_token;
}
async function dispatchCloudRunJob(jobId, manifest) {
  if (!CLOUD_RUN_PROJECT || !CLOUD_RUN_LOCATION || !RENDERER_JOB_NAME) throw new Error("Cloud Run Jobs mode requires CLOUD_RUN_PROJECT, CLOUD_RUN_LOCATION, and RENDERER_JOB_NAME.");
  const token = await googleAccessToken();
  const endpoint = `https://run.googleapis.com/v2/projects/${encodeURIComponent(CLOUD_RUN_PROJECT)}/locations/${encodeURIComponent(CLOUD_RUN_LOCATION)}/jobs/${encodeURIComponent(RENDERER_JOB_NAME)}:run`;
  const inlineManifest = encodeRenderManifest(manifest);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ overrides: { containerOverrides: [{ env: [
      { name: "RENDER_JOB_ID", value: jobId },
      ...(inlineManifest ? [{ name: "RENDER_JOB_MANIFEST_B64", value: inlineManifest }] : [])
    ] }] } }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Cloud Run Job dispatch failed: HTTP ${response.status}`);
  // jobs.run returns a long-running Operation. Its metadata carries the
  // Execution resource; data.name is the Operation name, not an Execution.
  const executionName = data.metadata?.name || data.response?.name;
  if (typeof executionName !== "string" || !executionName.includes("/executions/")) {
    throw new Error("Cloud Run jobs.run response did not include an Execution resource name.");
  }
  return executionName;
}
async function reconcileCloudRunExecution(jobId, record) {
  if (!CLOUD_RUN_JOBS_MODE || !record.executionName || !["queued", "rendering"].includes(record.status)) return record;
  const token = await googleAccessToken();
  const endpoint = "https://run.googleapis.com/v2/" + record.executionName.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(endpoint, { headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Cloud Run execution lookup failed: HTTP " + response.status);
  const execution = await response.json();
  const result = reconcileCloudRunResult(record, execution);
  // A successful execution can finish before its GCSFuse-written status file
  // becomes visible to the long-lived renderer service service mount. Never
  // write the stale service-side record over the worker's preview_ready record.
  if (result.persist) await persistJob(jobId, result.record);
  return result.record;
}
async function withJobLock(jobId, operation) {
  const previous = jobLocks.get(jobId) || Promise.resolve();
  let release;
  const current = new Promise(resolve => { release = resolve; });
  jobLocks.set(jobId, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (jobLocks.get(jobId) === current) jobLocks.delete(jobId);
  }
}
async function queueRender(jobId, manifest, edits = {}, revision = 0, isEdit = false) {
  return withJobLock(jobId, () => queueRenderUnlocked(jobId, manifest, edits, revision, isEdit));
}
async function queueRenderUnlocked(jobId, manifest, edits = {}, revision = 0, isEdit = false) {
  const existing = await loadJob(jobId);
  if (isEdit) {
    if (!existing?.manifest) throw new Error("Original render manifest is unavailable.");
    if (["queued", "rendering"].includes(existing.status)) throw new Error("This render job is already active; wait for it to finish before editing.");
    manifest = manifest || existing.manifest;
    if (manifest.jobId !== jobId) throw new Error("Revision manifest jobId must match the original render job.");
    validateManifest(manifest);
    revision = (existing.revision || 0) + 1;
  } else if (existing) {
    throw new Error("A render job with this jobId already exists; use the preview edit endpoint to create a new revision.");
  }
  const record = { status: CLOUD_RUN_JOBS_MODE ? "queued" : "rendering", manifest, edits, revision, updatedAt: new Date().toISOString() };
  await persistJob(jobId, record);
  if (CLOUD_RUN_JOBS_MODE) {
    let executionName;
    try {
      executionName = await dispatchCloudRunJob(jobId, manifest);
      // The worker may start (or even finish) before :run returns. Merge the
      // execution name into the latest persisted record rather than overwriting
      // a worker's rendering/terminal state with the stale queued snapshot.
      const latest = await loadJob(jobId) || record;
      await persistJob(jobId, { ...latest, executionName, updatedAt: new Date().toISOString() });
    } catch (error) {
      // A network timeout can happen after Cloud Run accepted the execution.
      // Never overwrite worker progress or automatically retry an ambiguous dispatch.
      const latest = await loadJob(jobId) || record;
      const message = error instanceof Error ? error.message : "Cloud Run Job dispatch outcome is unknown";
      if (["rendering", "preview_ready", "failed"].includes(latest.status)) {
        await persistJob(jobId, { ...latest, dispatchWarning: message, updatedAt: new Date().toISOString() });
      } else {
        await persistJob(jobId, {
          ...latest,
          status: "dispatch_unknown",
          dispatchOutcomeUnknown: true,
          error: message,
          updatedAt: new Date().toISOString()
        });
      }
      return { status: (await loadJob(jobId))?.status || "dispatch_unknown", dispatchOutcomeUnknown: true };
    }
    return { status: "queued", executionName };
  }
  void withJobLock(jobId, async () => {
    try {
      const result = await render(jobId, manifest, edits);
      await persistJob(jobId, { ...result, status: "preview_ready", manifest, revision: result.revision, updatedAt: new Date().toISOString() });
    } catch (error) {
      await persistJob(jobId, { ...record, status: "failed", error: error instanceof Error ? error.message : "Render failed", updatedAt: new Date().toISOString() });
    }
  });
}
async function runRenderWorker(jobId) {
  return withJobLock(jobId, () => runRenderWorkerUnlocked(jobId));
}
async function runRenderWorkerUnlocked(jobId) {
  console.info(JSON.stringify({ event: "render_worker_started", jobId, execution: process.env.CLOUD_RUN_EXECUTION || null }));
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new Error("RENDER_JOB_ID is invalid.");
  // Cloud Run Jobs may start before a dispatcher-side GCSFuse write is visible
  // in the execution's fresh mount. Retry briefly instead of failing on ENOENT.
  let record = await loadJob(jobId);
  // Pass small manifests directly in the Cloud Run execution override so a
  // fresh GCSFuse mount does not have to observe the dispatcher's first write.
  const inlineManifest = decodeRenderManifest(process.env.RENDER_JOB_MANIFEST_B64);
  if (!record?.manifest && inlineManifest) {
    if (inlineManifest.jobId && inlineManifest.jobId !== jobId) {
      throw new Error("Inline render manifest jobId does not match RENDER_JOB_ID.");
    }
    validateManifest(inlineManifest);
    record = {
      ...(record || {}),
      status: record?.status || "queued",
      manifest: inlineManifest,
      edits: record?.edits || {},
      revision: record?.revision || 0,
      updatedAt: new Date().toISOString()
    };
    await persistJob(jobId, record);
    console.info(JSON.stringify({ event: "render_manifest_loaded_from_execution_override", jobId }));
  }
  for (let attempt = 1; !record?.manifest && attempt <= 12; attempt++) {
    console.info(JSON.stringify({ event: "render_manifest_not_visible_yet", jobId, attempt }));
    if (attempt < 12) await new Promise(resolve => setTimeout(resolve, 500));
    record = await loadJob(jobId);
  }
  if (!record?.manifest) {
    const error = new Error("Render job manifest was not found in the execution override or shared persistent volume after 6 seconds.");
    console.error(JSON.stringify({ event: "render_manifest_unavailable", jobId, error: error.message }));
    await persistJob(jobId, { ...(record || {}), status: "failed", error: error.message, updatedAt: new Date().toISOString() });
    throw error;
  }
  console.info(JSON.stringify({ event: "render_manifest_loaded", jobId, sceneCount: record.manifest.voiceoverTracks?.length || 0, status: record.status }));
  if (record.status === "preview_ready" && record.previewPath) {
    try {
      await stat(record.previewPath);
      console.info(JSON.stringify({ event: "render_already_complete", jobId }));
      return;
    } catch { /* Missing output: allow the worker to attempt recovery. */ }
  }
  await persistJob(jobId, { ...record, status: "rendering", startedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  try {
    console.info(JSON.stringify({ event: "render_pipeline_started", jobId }));
    const result = await render(jobId, record.manifest, record.edits || {});
    await persistJob(jobId, { ...result, status: "preview_ready", manifest: record.manifest, revision: result.revision, executionName: process.env.CLOUD_RUN_EXECUTION || null, updatedAt: new Date().toISOString() });
    console.info(JSON.stringify({ event: "render_pipeline_succeeded", jobId, byteLength: result.byteLength, durationSeconds: result.durationSeconds }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Render failed";
    console.error(JSON.stringify({ event: "render_pipeline_failed", jobId, error: message, stack: error instanceof Error ? error.stack : null }));
    await persistJob(jobId, { ...record, status: "failed", error: message, updatedAt: new Date().toISOString() });
    throw error;
  }
}
async function persistJob(jobId, record) {
  await writeFile(path.join(JOBS_DIR, `${jobId}.json`), JSON.stringify(record), "utf8");
  jobs.set(jobId, record);
  return record;
}
async function loadJob(jobId) {
  // Always read the shared volume first: another Cloud Run instance / Job
  // execution may have updated this record since this process cached it.
  try {
    const record = JSON.parse(await readFile(path.join(JOBS_DIR, `${jobId}.json`), "utf8"));
    jobs.set(jobId, record);
    return record;
  } catch (error) {
    // The persisted record is authoritative. A stale process cache must never
    // resurrect a deleted or not-yet-visible job record.
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}
function auth(req) {
  if (!SECRET) return false;
  return req.headers.authorization === `Bearer ${SECRET}`;
}
function authDiagnostic(req) {
  const authorization = req.headers.authorization;
  const hasBearerPrefix = typeof authorization === "string" && authorization.startsWith("Bearer ");
  const suppliedToken = hasBearerPrefix ? authorization.slice(7) : null;
  return {
    event: "renderer_auth_rejected",
    method: req.method,
    path: new URL(req.url, `http://${req.headers.host}`).pathname,
    secretConfigured: Boolean(SECRET),
    authorizationHeaderPresent: typeof authorization === "string" && authorization.length > 0,
    bearerPrefixPresent: hasBearerPrefix,
    tokenMatchesConfiguredSecret: Boolean(SECRET && suppliedToken !== null && suppliedToken === SECRET)
  };
}
async function body(req, max = 2 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) throw new Error("Request body too large."); chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function safeAssetUrl(value) {
  const url = new URL(value);
  const hostname = url.hostname.toLowerCase();
  const allowed = [...ALLOWED_HOSTS].some(host => hostname === host || hostname.endsWith("." + host));
  if (url.protocol !== "https:" || url.username || url.password || url.hash || !allowed) throw new Error("Asset URL host is not allowlisted or URL is not safe HTTPS.");
  return url;
}
async function download(url, target, maxBytes) {
  const response = await fetch(safeAssetUrl(url), { signal: AbortSignal.timeout(60_000), redirect: "error" });
  if (!response.ok) throw new Error(`Asset download failed with HTTP ${response.status}.`);
  const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!(type.startsWith("image/") || type.startsWith("audio/"))) throw new Error("Asset server returned an unexpected content type.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > maxBytes) throw new Error("Downloaded asset is empty or exceeds its size limit.");
  await writeFile(target, bytes);
}
function capture(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk.toString(); });
    child.stderr.on("data", chunk => { stderr += chunk.toString(); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(stdout.trim()) : reject(new Error(`${command} exited ${code}: ${stderr}`)));
  });
}
async function probeDuration(file) {
  const value = await capture("ffprobe", ["-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",file]);
  const duration = Number(value);
  if (!Number.isFinite(duration) || duration <= 0 || duration > 3600) throw new Error("Unable to determine a valid voiceover audio duration.");
  return duration;
}
function srtTimestamp(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), milli = ms % 1000;
  return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")},${String(milli).padStart(3,"0")}`;
}
function buildTimedSubtitles(tracks, durations) {
  let cursor = 0, index = 1; const cues = [];
  tracks.forEach((track, sceneIndex) => {
    const words = String(track.narrationText || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) { cursor += durations[sceneIndex]; return; }
    const chunks = [];
    for (let i=0;i<words.length;i+=8) chunks.push(words.slice(i,i+8).join(" "));
    const weights = chunks.map(chunk => Math.max(1,chunk.split(/\s+/).length));
    const total = weights.reduce((a,b)=>a+b,0);
    let local = cursor;
    chunks.forEach((chunk,i) => {
      const end = i===chunks.length-1 ? cursor+durations[sceneIndex] : local+durations[sceneIndex]*(weights[i]/total);
      cues.push(`${index++}\n${srtTimestamp(local)} --> ${srtTimestamp(end)}\n${chunk}\n`);
      local=end;
    });
    cursor += durations[sceneIndex];
  });
  return cues.join("\n");
}
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => { stderr += chunk.toString(); if (stderr.length > 12000) stderr = stderr.slice(-12000); });
    child.on("error", error => {
      console.error(JSON.stringify({ event: "render_command_failed", command, error: error instanceof Error ? error.message : "spawn failed" }));
      reject(error);
    });
    child.on("close", code => {
      if (code === 0) return resolve();
      const diagnostic = stderr.slice(-4000);
      console.error(JSON.stringify({ event: "render_command_failed", command, exitCode: code, stderr: diagnostic }));
      reject(new Error(`FFmpeg exited ${code}: ${diagnostic}`));
    });
  });
}
function validateManifest(m) {
  if (!m || typeof m.jobId !== "string" || !Array.isArray(m.voiceoverTracks) || !m.voiceoverTracks.length || !m.subtitles || typeof m.subtitles.content !== "string") throw new Error("Invalid render manifest.");
  if (m.renderMode !== undefined && !["programmatic", "generic_character", "multi_character", "blender_3d"].includes(m.renderMode)) throw new Error("renderMode is unsupported.");
  if (m.renderRuntime !== undefined && !["ffmpeg", "hyperframes"].includes(m.renderRuntime)) throw new Error("renderRuntime must be ffmpeg or hyperframes.");
  if (m.outputResolution !== undefined && !["1080p", "720p"].includes(m.outputResolution)) throw new Error("outputResolution must be 1080p or 720p.");
  if (m.frameRate !== undefined && ![24, 30].includes(m.frameRate)) throw new Error("frameRate must be 24 or 30.");
  if (m.transitionStyle !== undefined && !["cut", "fade", "dissolve", "slide"].includes(m.transitionStyle)) throw new Error("transitionStyle is unsupported.");
  const tracks = [...m.voiceoverTracks].sort((a,b) => a.sceneNumber-b.sceneNumber);
  let cursor = 0;
  for (const t of tracks) {
    const hasFlowAsset = typeof t.googleFlowAssetPath === "string";
    const programmatic = m.renderMode === "programmatic";
    const genericCharacter = m.renderMode === "generic_character";
    const multiCharacter = m.renderMode === "multi_character";
    const blender3d = m.renderMode === "blender_3d";
    if ((programmatic || genericCharacter || multiCharacter || blender3d) && m.language !== undefined) resolveCaptionLanguage(m.language);
    if ((programmatic || genericCharacter || multiCharacter || blender3d) && m.programmaticAudioMode !== undefined && !["narration_with_music", "music_only", "silent"].includes(m.programmaticAudioMode)) throw new Error("Programmatic audio mode must be narration_with_music, music_only or silent.");
    const expectedFlowPath = "google-flow-imports/" + m.jobId + "/scene-" + t.sceneNumber + ".mp4";
    const validProgrammaticScene = programmatic && typeof t.visualTheme === "string" && typeof t.narrationText === "string" && t.narrationText.length <= 1000 && (t.audioUrl === undefined || typeof t.audioUrl === "string");
    let validGenericCharacterScene = false;
    if (genericCharacter && typeof t.narrationText === "string" && t.narrationText.length <= 1000 && (t.audioUrl === undefined || typeof t.audioUrl === "string") && (t.onScreenText === undefined || (typeof t.onScreenText === "string" && t.onScreenText.length <= 200)) && t.characterSpec && typeof t.characterSpec === "object" && !Array.isArray(t.characterSpec)) {
      try {
        validateCharacterSpec(t.characterSpec);
        validGenericCharacterScene = (t.characterAction === undefined || ["idle","wave","talk","walk","run","jump","dance","point","turn","sit"].includes(t.characterAction)) && (t.characterExpression === undefined || ["happy","sad","surprised","angry","thinking","neutral"].includes(t.characterExpression));
      } catch { validGenericCharacterScene = false; }
    }
    let validBlender3dScene = false;
    if (blender3d && typeof t.narrationText === "string" && t.narrationText.length <= 1000 && (t.audioUrl === undefined || typeof t.audioUrl === "string") && t.characterSpec && typeof t.characterSpec === "object" && !Array.isArray(t.characterSpec)) {
      try {
        validateCharacterSpec(t.characterSpec);
        validBlender3dScene = (t.characterAction === undefined || ["idle","wave","talk","walk","run","jump","dance","point","turn","sit"].includes(t.characterAction)) && (t.characterExpression === undefined || ["happy","sad","surprised","angry","thinking","neutral"].includes(t.characterExpression));
      } catch { validBlender3dScene = false; }
    }
    let validMultiCharacterScene = false;
    let multiCharacterValidationError = "";
    if (multiCharacter && typeof t.narrationText === "string" && t.narrationText.length <= 1000 && (t.audioUrl === undefined || typeof t.audioUrl === "string") && t.sceneSpec && typeof t.sceneSpec === "object" && !Array.isArray(t.sceneSpec)) {
      try { validateMultiCharacterScene(t.sceneSpec); validMultiCharacterScene = true; }
      catch (error) { multiCharacterValidationError = error instanceof Error ? error.message : "Unknown character scene validation error."; }
    }
    const validProviderScene = typeof t.audioUrl === "string" && (hasFlowAsset ? t.googleFlowAssetPath === expectedFlowPath : typeof t.imageUrl === "string");
    const invalidTiming = !Number.isInteger(t.sceneNumber) || !Number.isFinite(t.startSeconds) || !Number.isFinite(t.durationSeconds) || t.startSeconds < 0 || t.durationSeconds <= 0 || Math.abs(t.startSeconds-cursor) > 0.05;
    if (invalidTiming) throw new Error(`Scene ${t.sceneNumber ?? "?"} has invalid or non-sequential timing; expected startSeconds=${cursor.toFixed(3)}.`);
    if (blender3d && (!validBlender3dScene || hasFlowAsset || t.durationSeconds > 30)) throw new Error(`Scene ${t.sceneNumber} has an invalid Blender 3D character specification or exceeds the 30-second scene limit.`);
    if (multiCharacter && !validMultiCharacterScene) throw new Error(`Scene ${t.sceneNumber} has an invalid multi-character sceneSpec: ${multiCharacterValidationError || "expected 1 to 4 cast members, each with a valid character object and unique id"}.`);
    if (multiCharacter && (hasFlowAsset || t.durationSeconds > 30)) throw new Error(`Scene ${t.sceneNumber} multi-character duration must be at most 30 seconds and cannot include a Google Flow asset.`);
    if ((programmatic && (!validProgrammaticScene || hasFlowAsset)) || (genericCharacter && (!validGenericCharacterScene || hasFlowAsset || t.durationSeconds > 30)) || (blender3d && !validBlender3dScene) || (!programmatic && !genericCharacter && !multiCharacter && !blender3d && !validProviderScene)) throw new Error(`Scene ${t.sceneNumber} is missing its required provider-free visual specification or licensed media assets.`);
    cursor += t.durationSeconds;
  }
  if (cursor > 3600) throw new Error("Render duration exceeds the one-hour safety limit.");
  return { tracks, duration: cursor };
}
async function render(jobId, manifest, edits = {}) {
  const { tracks, duration } = validateManifest(manifest);
  const motionPolicy = resolveAiMotionPolicy({ enabled: AI_MOTION_ENABLED, bucket: AI_MOTION_BUCKET, manifest, sceneCount: tracks.length, maxScenes: AI_MOTION_MAX_SCENES });
  const programmaticMode = manifest.renderMode === "programmatic";
  const genericCharacterMode = manifest.renderMode === "generic_character";
  const multiCharacterMode = manifest.renderMode === "multi_character";
  const blender3dMode = manifest.renderMode === "blender_3d";
  if ((programmaticMode || genericCharacterMode || multiCharacterMode || blender3dMode) && (manifest.enableAiMotion === true || manifest.requireAiMotionForAllScenes === true)) throw new Error("Provider-free animation modes cannot request paid AI motion.");
  const work = await mkdtemp(path.join(tmpdir(), "yt-render-"));
  const finalDir = path.resolve(DATA_DIR, jobId);
  try {
    await mkdir(finalDir, { recursive: true });
    const clips = []; const actualDurations = []; const aiMotionScenes = [];
    const renderConfig = resolveRenderConfig(manifest);
    const { width, height, fps } = renderConfig;
    for (const [index, track] of tracks.entries()) {
      const image = path.join(work, `scene-${index}.img`);
      const audio = path.join(work, programmaticAudioFilename(index));
      const clip = path.join(work, `clip-${index}.mp4`);
      const hasFlowAsset = typeof track.googleFlowAssetPath === "string";
      let generatedVideoPath;
      if (hasFlowAsset) {
        generatedVideoPath = resolveGoogleFlowAssetPath({ dataDir: DATA_DIR, jobId, sceneNumber: track.sceneNumber, assetPath: track.googleFlowAssetPath });
        await stat(generatedVideoPath).catch(() => { throw new Error(`Google Flow MP4 is missing for scene ${track.sceneNumber}; upload it to the private media bucket at ${track.googleFlowAssetPath}.`); });
        const videoStream = await capture("ffprobe", ["-v","error","-select_streams","v:0","-show_entries","stream=codec_type","-of","csv=p=0",generatedVideoPath]);
        if (videoStream !== "video") throw new Error(`Google Flow asset for scene ${track.sceneNumber} is not a valid video file.`);
      } else if (!programmaticMode && !genericCharacterMode && !multiCharacterMode && !blender3dMode) {
        await download(track.imageUrl, image, 8*1024*1024);
      }
      if ((programmaticMode || genericCharacterMode || multiCharacterMode || blender3dMode) && typeof track.audioUrl === "string" && manifest.programmaticAudioMode !== "music_only") {
        await download(track.audioUrl, audio, 20*1024*1024);
        if (manifest.programmaticAudioMode !== "silent") {
          const music = path.join(work, `scene-${index}.music.mp3`);
          const mixed = path.join(work, `scene-${index}.mixed.m4a`);
          await run("ffmpeg", buildProgrammaticAudioArgs({ durationSeconds: track.durationSeconds, outputPath: music }));
          await run("ffmpeg", buildProgrammaticAudioMixArgs({ durationSeconds: track.durationSeconds, narrationPath: audio, musicPath: music, outputPath: mixed }));
          await rm(audio, { force: true });
          await writeFile(audio, await readFile(mixed));
        }
      } else if (programmaticMode || genericCharacterMode || multiCharacterMode || blender3dMode) {
        if (manifest.programmaticAudioMode === "silent") {
          await run("ffmpeg", buildSilentAudioArgs({ durationSeconds: track.durationSeconds, outputPath: audio }));
        } else {
          await run("ffmpeg", buildProgrammaticAudioArgs({ durationSeconds: track.durationSeconds, outputPath: audio }));
        }
      } else {
        await download(track.audioUrl, audio, 20*1024*1024);
      }
      const audioDuration = await probeDuration(audio);
      const durationForScene = Number(Math.max(track.durationSeconds, audioDuration).toFixed(3));
      if ((genericCharacterMode || multiCharacterMode || blender3dMode) && durationForScene > 30) throw new Error("Procedural character scene audio must be 30 seconds or shorter.");
      actualDurations.push(durationForScene);
      // Narration subtitles are burned in once after scene joining. Keep per-scene text opt-in to avoid duplicate Marathi captions by default.
      const overlay = manifest.renderSceneOverlays === true && typeof track.onScreenText === "string" ? track.onScreenText.trim().slice(0, 200) : "";
      let overlayFile;
      if (overlay) {
        overlayFile = path.join(work, `scene-${index}.overlay.txt`);
        await writeFile(overlayFile, overlay, "utf8");
      }
      // Programmatic title cards use language-specific Noto fonts; final SRT captions are rendered by FFmpeg/libass.
// Existing provider-mode overlay font: drawtext=fontfile=/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf.
      // AI motion is opt-in per manifest and runtime; strict mode requires every scene, with a configurable scene cap.
      // All narration remains the authoritative audio track; generated video audio is discarded.
      const canGenerateAiMotion = !programmaticMode && !genericCharacterMode && !multiCharacterMode && !blender3dMode && !hasFlowAsset && motionPolicy.enabled && index < motionPolicy.maxScenes;
      if (canGenerateAiMotion) {
        const imageBytes = await readFile(image);
        const isPng = imageBytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
        const isJpeg = imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff;
        if (!isPng && !isJpeg) throw new Error("AI motion input image is not a valid PNG/JPEG.");
        const motionDir = path.join(finalDir, "ai-motion");
        await mkdir(motionDir, { recursive: true });
        const inputName = "input-scene-" + index + (isJpeg ? ".jpg" : ".png");
        const inputPath = path.join(motionDir, inputName);
        await writeFile(inputPath, imageBytes);
        const inputUri = "gs://" + AI_MOTION_BUCKET + "/" + jobId + "/ai-motion/" + inputName;
        const outputPrefix = "gs://" + AI_MOTION_BUCKET + "/" + jobId + "/ai-motion/output-scene-" + index + "/";
        const token = await googleAccessToken();
        let motion;
        try {
          motion = await generateImageToVideo({
            projectId: process.env.GOOGLE_CLOUD_PROJECT || CLOUD_RUN_PROJECT,
            accessToken: token,
            inputImageUri: inputUri,
            outputPrefix,
            bucket: AI_MOTION_BUCKET,
            prompt: imageToVideoPrompt(track),
            aspectRatio: manifest.aspectRatio === "9:16" ? "9:16" : "16:9",
            durationSeconds: Math.min(15, Math.max(3, Math.ceil(durationForScene))),
            maxWaitMs: AI_MOTION_SCENE_WAIT_MS,
          });
        } catch (error) {
          if (motionPolicy.strict || !isAiMotionProviderUnavailable(error)) throw error;
          const reason = error instanceof Error ? error.message.slice(0, 500) : "AI motion provider unavailable";
          console.warn(JSON.stringify({ event: "ai_motion_provider_fallback", jobId, sceneNumber: track.sceneNumber, reason }));
        }
        if (motion) {
          generatedVideoPath = path.join(DATA_DIR, motion.objectName);
          let available = false;
          for (let attempt = 0; attempt < 30; attempt++) {
            try { await stat(generatedVideoPath); available = true; break; }
            catch { await new Promise(resolve => setTimeout(resolve, 1000)); }
          }
          if (!available) throw new Error("AI motion video was generated but is not visible on the shared media volume.");
          aiMotionScenes.push({ sceneNumber: track.sceneNumber, model: motion.model, interactionId: motion.interactionId });
        }
      }
      if (blender3dMode) {
        const result = await renderBlenderScene({
          scene: {
            character: track.characterSpec,
            action: track.characterAction || "idle",
            expression: track.characterExpression || "happy",
            background: track.backgroundSpec,
            cameraSpec: track.sceneSpec?.cameraSpec,
            cameraMovement: manifest.cameraMovement || "automatic",
            cameraCues: track.cameraCues,
            cameraPathCues: track.cameraPathCues,
            armTargets: track.armTargets,
            legTargets: track.legTargets,
            leadGazeTarget: track.leadGazeTarget,
            rigProfile: track.rigProfile,
            assetProvenance: track.assetProvenance,
            motionCues: track.motionCues,
            handCues: track.handCues,
            expressionCues: track.expressionCues,
            propInteractions: track.propInteractions,
            lookPreset: track.lookPreset,
            particleEffect: track.particleEffect,
            renderFx: track.renderFx,
            actors: track.actors,
            mouthCues: track.mouthCues ?? (Array.isArray(track.sceneSpec?.characters) ? track.sceneSpec.characters[0]?.mouthCues ?? [] : []),
            seed: track.sceneNumber
          },
          durationSeconds: durationForScene,
          width,
          height,
          fps,
          workDir: work,
          timeoutMs: Math.min(2700000, Math.max(120000, 4500000 * durationForScene / Math.max(1, Number(manifest.targetDurationSeconds) || durationForScene)))
        });
        await run("ffmpeg", buildFrameSequenceVideoArgs({
          width, height, durationSeconds: durationForScene,
          framePattern: result.framePattern, audioPath: audio,
          outputPath: clip, fps
        }));
      } else if (multiCharacterMode) {
        const frames = buildMultiCharacterFrames({ scene: track.sceneSpec, durationSeconds: durationForScene, width, height, fps });
        const frameDir = path.join(work, `multi-character-${index}`);
        await mkdir(frameDir, { recursive: true });
        const frameFiles = [];
        for (const [frameIndex, svg] of frames.entries()) {
          const frameName = `frame-${String(frameIndex).padStart(5, "0")}`;
          const svgPath = path.join(frameDir, `${frameName}.svg`);
          const pngPath = path.join(frameDir, `${frameName}.png`);
          await writeFile(svgPath, svg, "utf8");
          frameFiles.push({ svgPath, pngPath });
        }
        await mapWithConcurrency(frameFiles, 2, ({ svgPath, pngPath }) => run("rsvg-convert", ["--format", "png", "--output", pngPath, svgPath]));
        const framePattern = path.join(frameDir, "frame-%05d.png");
        await run("ffmpeg", buildFrameSequenceVideoArgs({ width, height, durationSeconds: durationForScene, framePattern, audioPath: audio, outputPath: clip, fps }));
      } else if (genericCharacterMode) {
        const frames = buildGenericCharacterFrames({
          fps,
          character: track.characterSpec,
          durationSeconds: durationForScene,
          width,
          height,
          action: track.characterAction || "idle",
          expression: track.characterExpression || "happy",
          title: track.onScreenText || track.characterSpec.name,
          backgroundSpec: track.backgroundSpec
        });
        const frameDir = path.join(work, `generic-character-${index}`);
        await mkdir(frameDir, { recursive: true });
        const frameFiles = [];
        for (const [frameIndex, svg] of frames.entries()) {
          const frameName = `frame-${String(frameIndex).padStart(5, "0")}`;
          const svgPath = path.join(frameDir, `${frameName}.svg`);
          const pngPath = path.join(frameDir, `${frameName}.png`);
          await writeFile(svgPath, svg, "utf8");
          frameFiles.push({ svgPath, pngPath });
        }
        await mapWithConcurrency(frameFiles, 2, ({ svgPath, pngPath }) =>
          run("rsvg-convert", ["--format", "png", "--output", pngPath, svgPath])
        );
        const framePattern = path.join(frameDir, "frame-%05d.png");
        await run("ffmpeg", buildFrameSequenceVideoArgs({ width, height, durationSeconds: durationForScene, framePattern, audioPath: audio, outputPath: clip, fps: 24 }));
      } else if (programmaticMode) {
        const titleFile = path.join(work, `scene-${index}.title.txt`);
        await writeFile(titleFile, track.onScreenText || track.narrationText, "utf8");
        const theme = resolveProgrammaticTheme(track.visualTheme);
        await run("ffmpeg", buildProgrammaticVideoArgs({ width, height, durationSeconds: durationForScene, sceneNumber: track.sceneNumber, theme, textFile: titleFile, audioPath: audio, outputPath: clip, language: manifest.language ?? "Marathi" }));
      } else if (generatedVideoPath) {
        const scaleCrop = "scale=" + width + ":" + height + ":force_original_aspect_ratio=increase,crop=" + width + ":" + height + ",setsar=1";
        await run("ffmpeg", ["-y","-stream_loop","-1","-i",generatedVideoPath,"-i",audio,"-t",String(durationForScene),"-map","0:v:0","-map","1:a:0","-vf",scaleCrop,"-af",`apad,atrim=duration=${durationForScene}`,"-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-ar","48000","-movflags","+faststart","-shortest",clip]);
      } else {
        const videoFilter = buildSceneVideoFilter({ width, height, durationSeconds: durationForScene, sceneNumber: track.sceneNumber, overlayFile });
        await run("ffmpeg", ["-y","-loop","1","-framerate","30","-i",image,"-i",audio,"-t",String(durationForScene),"-vf",videoFilter,"-af",`apad,atrim=duration=${durationForScene}`,"-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-ar","48000","-movflags","+faststart","-shortest",clip]);
      }
      clips.push(clip);
    }
    if (motionPolicy.strict && aiMotionScenes.length !== tracks.length) throw new Error("Strict AI motion render incomplete: every scene must have a confirmed provider-generated motion clip.");
    const rawVideo = path.join(work, "joined.mp4");
    if (renderConfig.renderRuntime === "hyperframes") {
      await renderHyperframesTimeline({ clipPaths: clips, durations: actualDurations, width, height, fps, outputPath: rawVideo, workDir: work });
    } else {
      await run("ffmpeg", buildSceneJoinArgs({
        clipPaths: clips,
        durations: actualDurations,
        transitions: tracks.map(track => track.transition ?? "cut"),
        outputPath: rawVideo,
      }));
    }
    const subtitle = path.join(work, "subtitles.srt");
    await writeFile(subtitle, edits.subtitleSrt ?? buildTimedSubtitles(tracks, actualDurations), "utf8");
    // FFmpeg faststart seeks backwards while writing MP4; keep that on local disk.
    const localOutput = path.join(work, "preview.mp4");
    const finalArgs = ["-y","-i",rawVideo];
    if (manifest.subtitles.content.trim()) finalArgs.push("-vf", "subtitles=" + subtitle.replaceAll("\\\\","/").replaceAll(":","\\\\:"));
    finalArgs.push("-r",String(fps),"-c:v","libx264","-preset","slow","-crf","18","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",localOutput);
    await run("ffmpeg", finalArgs);
    const finalDuration = await probeDuration(localOutput);
    const sceneDurationTotal = actualDurations.reduce((total, seconds) => total + seconds, 0);
    const transitionOverlap = renderConfig.renderRuntime === "hyperframes" ? 0 : tracks.slice(1).reduce((total, track) => total + ((track.transition ?? "cut") === "cut" ? 0.01 : 0.35), 0);
    const expectedDurationSeconds = Number(Math.max(0.001, sceneDurationTotal - transitionOverlap).toFixed(3));
    const quietWindowBudget = Number(process.env.MEDIA_QA_MAX_QUIET_AUDIO_WINDOWS);
    const qaExpected = { width, height, fps, durationSeconds: expectedDurationSeconds, durationToleranceSeconds: Math.max(0.25, 1 / fps), maxSilenceSeconds: 8 };
    if (Number.isInteger(quietWindowBudget) && quietWindowBudget >= 0 && quietWindowBudget <= 3600) {
      qaExpected.maxQuietAudioWindows = quietWindowBudget;
      qaExpected.minAudioWindowRmsDb = Number.isFinite(Number(process.env.MEDIA_QA_MIN_WINDOW_RMS_DB))
        ? Math.max(-90, Math.min(-10, Number(process.env.MEDIA_QA_MIN_WINDOW_RMS_DB))) : -55;
    }
    const consecutiveQuietBudget = Number(process.env.MEDIA_QA_MAX_CONSECUTIVE_QUIET_AUDIO_WINDOWS);
    if (Number.isInteger(consecutiveQuietBudget) && consecutiveQuietBudget >= 0 && consecutiveQuietBudget <= 3600) {
      qaExpected.maxConsecutiveQuietAudioWindows = consecutiveQuietBudget;
      qaExpected.minAudioWindowRmsDb = Number.isFinite(Number(process.env.MEDIA_QA_MIN_WINDOW_RMS_DB))
        ? Math.max(-90, Math.min(-10, Number(process.env.MEDIA_QA_MIN_WINDOW_RMS_DB))) : -55;
    }
    const readOptionalQaNumber = (name) => {
      const raw = process.env[name];
      return typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
    };
    const truePeakCeiling = readOptionalQaNumber("MEDIA_QA_MAX_TRUE_PEAK_DBFS");
    if (Number.isFinite(truePeakCeiling)) qaExpected.maxTruePeakDbfs = Math.max(-9, Math.min(0, truePeakCeiling));
    const minIntegratedLufs = readOptionalQaNumber("MEDIA_QA_MIN_INTEGRATED_LUFS");
    if (Number.isFinite(minIntegratedLufs)) qaExpected.minIntegratedLufs = Math.max(-40, Math.min(-5, minIntegratedLufs));
    const maxIntegratedLufs = readOptionalQaNumber("MEDIA_QA_MAX_INTEGRATED_LUFS");
    if (Number.isFinite(maxIntegratedLufs)) qaExpected.maxIntegratedLufs = Math.max(-40, Math.min(-5, maxIntegratedLufs));
    if (Number.isFinite(qaExpected.minIntegratedLufs) && Number.isFinite(qaExpected.maxIntegratedLufs) && qaExpected.minIntegratedLufs > qaExpected.maxIntegratedLufs) {
      throw new Error("MEDIA_QA_MIN_INTEGRATED_LUFS must not exceed MEDIA_QA_MAX_INTEGRATED_LUFS.");
    }
    const qa = await inspectMediaFile({ file: localOutput, expected: qaExpected });
    if (qa.status !== "pass") throw new Error("Automated media QA failed: " + qa.checks.filter(item => item.status === "fail").map(item => item.name + ": " + item.details).join("; "));
    const bytes = await readFile(localOutput);
    if (!bytes.length) throw new Error("FFmpeg returned an empty render preview.");
    // Upload only the completed MP4 to GCSFuse, avoiding seek/out-of-order writes.
    const output = path.join(finalDir, "preview.mp4");
    await writeFile(output, bytes);
    const info = await stat(output);
    return { jobId, status: "preview_ready", previewPath: output, byteLength: info.size, durationSeconds: finalDuration, sceneCount: tracks.length, aiMotionScenes, mediaQa: qa, renderRuntime: renderConfig.renderRuntime || "ffmpeg", revision: (jobs.get(jobId)?.revision || 0) + 1 };
  } finally { await rm(work, { recursive: true, force: true }); }
}
const app = http.createServer(async (req,res) => {
  const incomingRequestId = req.headers["x-request-id"];
  const requestId = typeof incomingRequestId === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(incomingRequestId) ? incomingRequestId : randomUUID();
  res.setHeader("x-request-id", requestId);
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  try {
    const url = requestUrl;
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { status: "ok", ffmpeg: "required-at-runtime", executionMode: CLOUD_RUN_JOBS_MODE ? "cloud-run-jobs" : "local", capabilities: { blender3d: Boolean(process.env.BLENDER_BIN && process.env.BLENDER_SCENE_SCRIPT) } });
    if (!auth(req)) {
      const diagnostics = authDiagnostic(req);
      console.error(JSON.stringify({ ...authDiagnostic(req), requestId }));
      // Surface only non-secret auth booleans to the trusted Worker caller so
      // diagnosis does not depend on Cloud Run stderr log visibility.
      return send(res, 401, { error: "Unauthorized", requestId, authDiagnostics: diagnostics });
    }
    if (req.method === "POST" && url.pathname === "/v1/images/generations") {
      if (process.env.RENDER_LEGACY_PAID_MEDIA_ENABLED !== "true") return send(res, 403, { error: "Legacy paid image generation is disabled. Klassyfic Studio uses code-generated character artwork." });
      const payload = await body(req, 64 * 1024);
      const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
      if (!prompt || prompt.length > 4000 || payload.n !== 1 || payload.response_format !== "b64_json") return send(res, 400, { error: "Expected one bounded prompt and response_format=b64_json." });
      const projectId = process.env.GOOGLE_CLOUD_PROJECT || CLOUD_RUN_PROJECT;
      const location = process.env.VERTEX_AI_LOCATION || "global";
      const model = process.env.VERTEX_IMAGE_MODEL || "gemini-2.5-flash-image";
      if (!projectId || payload.model !== model) return send(res, 503, { error: "Vertex image generation is not configured for this model." });
      const aspectRatio = payload.size === "1024x1792" ? "9:16" : payload.size === "1024x1024" ? "1:1" : "16:9";
      const token = await googleAccessToken();
      const generated = await generateVertexImage({ projectId, location, model, prompt, aspectRatio, accessToken: token });
      return send(res, 200, { data: [{ b64_json: generated.base64, mime_type: generated.mimeType }] });
    }
    if (req.method === "POST" && url.pathname === "/v1/audio/speech") {
      if (process.env.RENDER_LEGACY_PAID_MEDIA_ENABLED !== "true") return send(res, 403, { error: "Legacy cloud TTS is disabled. Use the self-hosted local speech endpoint." });
      const payload = await body(req, 64 * 1024);
      console.info(JSON.stringify({ event: "tts_request_received", requestId, method: req.method, path: url.pathname, inputLength: typeof payload.input === "string" ? payload.input.length : 0, voice: typeof payload.voice === "string" ? payload.voice : process.env.GOOGLE_TTS_VOICE || "mr-IN-Chirp3-HD-Achird" }));
      const input = typeof payload.input === "string" ? payload.input.trim() : "";
      const voice = typeof payload.voice === "string" ? payload.voice : process.env.GOOGLE_TTS_VOICE || "mr-IN-Chirp3-HD-Achird";
      if (!input || input.length > 5000 || payload.response_format !== "mp3") return send(res, 400, { error: "Expected non-empty text (maximum 5000 characters) and response_format=mp3." });
      const projectId = process.env.GOOGLE_CLOUD_PROJECT || CLOUD_RUN_PROJECT;
      if (!projectId) return send(res, 503, { error: "Google Cloud Text-to-Speech is not configured." });
      const token = await googleAccessToken();
      const audio = await synthesizeCloudSpeech({ projectId, text: input, voiceName: voice, accessToken: token });
      console.info(JSON.stringify({ event: "tts_request_succeeded", requestId, audioBytes: audio.length }));
      res.writeHead(200, { "content-type": "audio/mpeg", "content-length": audio.length, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-request-id": requestId });
      return res.end(audio);
    }
    if (req.method === "GET" && url.pathname === "/v1/tts/health") {
      const useMithi = Boolean(process.env.MITHI_TTS_API_URL);
      const configuredUrl = useMithi ? process.env.MITHI_TTS_API_URL : process.env.INDIC_TTS_API_URL;
      const apiKey = useMithi ? process.env.MITHI_TTS_API_KEY : process.env.INDIC_TTS_API_KEY;
      if (!configuredUrl || !apiKey) return send(res, 503, { status: "not_configured", model_ready: false });
      let serviceUrl;
      try { serviceUrl = new URL(configuredUrl); } catch { return send(res, 503, { status: "misconfigured", model_ready: false }); }
      if (serviceUrl.protocol !== "https:" || serviceUrl.username || serviceUrl.password || serviceUrl.search || serviceUrl.hash) {
        return send(res, 503, { status: "misconfigured", model_ready: false });
      }
      try {
        const identityToken = await cloudRunIdentityToken(serviceUrl.origin);
        const upstream = await fetch(new URL("/health", serviceUrl), {
          headers: { Authorization: "Bearer " + identityToken, "X-API-Key": apiKey },
          signal: AbortSignal.timeout(15000)
        });
        const health = await upstream.json().catch(() => ({}));
        if (!upstream.ok) return send(res, 503, { status: "unavailable", model_ready: false, httpStatus: upstream.status });
        return send(res, health.model_ready === true ? 200 : 503, {
          status: health.status || "unknown",
          model_ready: health.model_ready === true,
          model: health.model || (useMithi ? "mithi-v2-flash" : "indic-parler-tts"),
          device: health.device || null
        });
      } catch (error) {
        console.error(JSON.stringify({ event: "tts_health_failed", requestId, error: error instanceof Error ? error.message : "unknown error" }));
        return send(res, 503, { status: "unavailable", model_ready: false });
      }
    }
    if (req.method === "POST" && url.pathname === "/v1/audio/mix") {
      const payload = await body(req, 24 * 1024 * 1024);
      const mixed = Array.isArray(payload.soundscapeTracks)
        ? await mixSoundscapeTracks({ tracks: payload.soundscapeTracks, ducking: payload.ducking !== false, duckingSettings: payload.duckingSettings ?? {} })
        : await mixDialogueTracks({ tracks: payload.tracks });
      res.writeHead(200, { "content-type": mixed.mimeType, "content-length": mixed.bytes.length, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-audio-provider": mixed.provider, "x-audio-mime-type": mixed.mimeType });
      return res.end(mixed.bytes);
    }
    if (req.method === "POST" && url.pathname === "/v1/audio/local-speech/submit") {
      const payload = await body(req, 64 * 1024);
      const queued = await submitIndicParlerSpeech({ text: payload.text, language: payload.language, style: payload.style, description: payload.description });
      return send(res, 202, queued);
    }
    if (req.method === "POST" && url.pathname === "/v1/audio/local-speech/status") {
      const payload = await body(req, 16 * 1024);
      const result = await getIndicParlerSpeechStatus({ batchId: payload.batchId });
      return send(res, 200, result);
    }
    if (req.method === "POST" && url.pathname === "/v1/audio/local-speech") {
      const payload = await body(req, 64 * 1024);
      const synthesisStartedAt = Date.now();
      const audio = await synthesizeLocalSpeech({ text: payload.text, voiceModel: payload.provider === "edge-tts" ? payload.edgeTtsVoice : process.env.MITHI_TTS_API_URL ? payload.mithiVoice : process.env.PIPER_VOICE_MODEL, language: payload.language, style: payload.style, description: payload.voiceDescription, provider: payload.provider });
      res.writeHead(200, { "content-type": audio.mimeType, "content-length": audio.bytes.length, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-audio-provider": audio.provider, "x-audio-mime-type": audio.mimeType, "x-tts-latency-ms": String(Date.now() - synthesisStartedAt), ...(audio.voiceModel ? { "x-tts-voice": audio.voiceModel } : {}) });
      return res.end(audio.bytes);
    }
    if (req.method === "POST" && url.pathname === "/v1/audio/lip-sync") {
      const payload = await body(req, 24 * 1024 * 1024);
      if (typeof payload.audioBase64 !== "string" || payload.audioBase64.length > Math.ceil(15 * 1024 * 1024 / 3) * 4 || payload.audioBase64.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload.audioBase64)) return send(res, 400, { error: "audioBase64 must be canonical Base64 within the 15 MiB limit." });
      const bytes = Buffer.from(payload.audioBase64, "base64");
      if (!bytes.length || bytes.length > 15 * 1024 * 1024 || bytes.toString("base64") !== payload.audioBase64) return send(res, 400, { error: "Lip-sync audio is empty, invalid or too large." });
      const isWav = payload.mimeType === "audio/wav" && bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE";
      const isMp3 = payload.mimeType === "audio/mpeg" && bytes.length >= 3 && (bytes.toString("ascii", 0, 3) === "ID3" || (bytes[0] === 255 && (bytes[1] & 224) === 224));
      if (!isWav && !isMp3) return send(res, 400, { error: "Lip-sync audio MIME type must match a valid WAV or MP3 file." });
      const dir = await mkdtemp(path.join(tmpdir(), "klassyfic-lipsync-input-"));
      try {
        const audioPath = path.join(dir, isWav ? "dialogue.wav" : "dialogue.mp3");
        await writeFile(audioPath, bytes);
        const result = await createLipSyncCues({ audioPath, dialogue: typeof payload.dialogue === "string" ? payload.dialogue : "", language: payload.language === "English" ? "English" : "non-English", outputDir: dir });
        return send(res, 200, result);
      } finally { await rm(dir, { recursive: true, force: true }); }
    }
    if (req.method === "POST" && url.pathname === "/v1/characters") {
      const payload = await body(req, 8 * 1024 * 1024);
      const record = await saveCharacter({ dataDir: DATA_DIR, owner: payload.owner, character: payload.character, metadata: payload.metadata || {}, referenceImageDataUrl: payload.referenceImageDataUrl });
      return send(res, 201, record);
    }
    if (req.method === "GET" && url.pathname === "/v1/characters") {
      const owner = url.searchParams.get("owner");
      return send(res, 200, { characters: await listCharacters({ dataDir: DATA_DIR, owner }) });
    }
    const characterMatch = url.pathname.match(/^\/v1\/characters\/([a-z0-9_-]{1,64})$/i);
    if (req.method === "GET" && characterMatch) {
      const record = await getCharacter({ dataDir: DATA_DIR, owner: url.searchParams.get("owner"), id: characterMatch[1] });
      return record ? send(res, 200, record) : send(res, 404, { error: "Character not found." });
    }
    const characterVersionMatch = url.pathname.match(/^\/v1\/characters\/([a-z0-9_-]{1,64})\/versions\/(\d+)$/i);
    if (req.method === "GET" && characterVersionMatch) {
      const record = await getCharacterVersion({ dataDir: DATA_DIR, owner: url.searchParams.get("owner"), id: characterVersionMatch[1], version: Number(characterVersionMatch[2]) });
      return record ? send(res, 200, record) : send(res, 404, { error: "Character version not found." });
    }
    const characterVersionsMatch = url.pathname.match(/^\/v1\/characters\/([a-z0-9_-]{1,64})\/versions$/i);
    if (req.method === "GET" && characterVersionsMatch) {
      const versions = await listCharacterVersions({ dataDir: DATA_DIR, owner: url.searchParams.get("owner"), id: characterVersionsMatch[1] });
      return send(res, 200, { characterId: characterVersionsMatch[1], versions });
    }
    if (req.method === "DELETE" && characterMatch) {
      return send(res, 200, await deleteCharacter({ dataDir: DATA_DIR, owner: url.searchParams.get("owner"), id: characterMatch[1] }));
    }
    if (req.method === "POST" && url.pathname === "/v1/shorts/preview") {
      const payload = await body(req, 256 * 1024);
      const preview = await createShortsPreview({ payload, allowedHosts: ALLOWED_HOSTS, dataDir: DATA_DIR });
      return send(res, 200, preview);
    }
    const shortsPreviewMatch = url.pathname.match(/^\/shorts-preview\/([0-9a-f-]{36})$/i);
    if (req.method === "GET" && shortsPreviewMatch) {
      const preview = await readShortsPreview({ previewId: shortsPreviewMatch[1], dataDir: DATA_DIR });
      res.writeHead(200, { "content-type": "video/mp4", "content-length": preview.byteLength, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-disposition": `inline; filename="shorts-${shortsPreviewMatch[1]}.mp4"` });
      return res.end(preview.bytes);
    }
    if (req.method === "POST" && url.pathname === "/render") {
      const payload = await body(req);
      const jobId = payload.jobId;
      if (typeof jobId !== "string" || !/^[0-9a-f-]{36}$/i.test(jobId)) return send(res,400,{error:"Invalid jobId"});
      validateManifest(payload.manifest);
      const queued = await queueRender(jobId, payload.manifest, payload.edits || {}, 0);
      return send(res, 202, { jobId, status: queued?.status || "queued", dispatchOutcomeUnknown: queued?.dispatchOutcomeUnknown || false, executionMode: CLOUD_RUN_JOBS_MODE ? "cloud-run-jobs" : "local" });
    }
    const statusMatch = url.pathname.match(new RegExp("^/jobs/([0-9a-f-]{36})$", "i"));
    if (req.method === "GET" && statusMatch) {
      let record = await loadJob(statusMatch[1]);
      if (!record) return send(res,404,{error:"Render job not found"});
      if (CLOUD_RUN_JOBS_MODE && record.executionName) {
        try { record = await reconcileCloudRunExecution(statusMatch[1], record); }
        catch (error) { process.stderr.write(`execution reconciliation failed for ${statusMatch[1]}: ${error instanceof Error ? error.message : "unknown error"}\n`); }
      }
      const { manifest: _manifest, previewPath: _path, ...publicRecord } = record;
      return send(res,200,publicRecord);
    }
    const inspectMatch = url.pathname.match(new RegExp("^/jobs/([0-9a-f-]{36})/inspect$", "i"));
    if (req.method === "GET" && inspectMatch) {
      const jobId = inspectMatch[1];
      const record = await loadJob(jobId);
      if (!record || record.status !== "preview_ready" || !record.previewPath) return send(res,404,{error:"A completed preview for this job was not found"});
      const probeText = await capture("ffprobe", ["-v","error","-show_format","-show_streams","-of","json",record.previewPath]);
      const probe = JSON.parse(probeText);
      const duration = Number(probe.format?.duration || record.durationSeconds || 0);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 3600) return send(res,422,{error:"Video duration is invalid"});
      const sampleTimes = [...new Set([0, Math.max(0,duration/2), Math.max(0,duration-0.15)])];
      const dir = await mkdtemp(path.join(tmpdir(),"video-inspect-"));
      try {
        const frames = [];
        for (let index=0; index<sampleTimes.length; index++) {
          const timestamp = sampleTimes[index];
          const target = path.join(dir, "frame-"+index+".jpg");
          await run("ffmpeg", ["-hide_banner","-loglevel","error","-ss",String(timestamp),"-i",record.previewPath,"-frames:v","1","-vf","scale='min(480,iw)':-2","-q:v","5","-y",target]);
          const bytes = await readFile(target);
          frames.push({timestampSeconds:Number(timestamp.toFixed(3)),mimeType:"image/jpeg",base64:bytes.toString("base64")});
        }
        const streams = (probe.streams || []).map(stream => ({
          index:stream.index,codecType:stream.codec_type,codecName:stream.codec_name,
          width:stream.width,height:stream.height,frameRate:stream.avg_frame_rate,
          sampleRate:stream.sample_rate,channels:stream.channels,duration:stream.duration
        }));
        return send(res,200,{
          jobId,durationSeconds:duration,formatName:probe.format?.format_name || null,
          sizeBytes:Number(probe.format?.size || record.byteLength || 0),
          bitRate:Number(probe.format?.bit_rate || 0),streams,frames,
          inspection:"ffprobe metadata and three representative JPEG frames"
        });
      } finally { await rm(dir,{recursive:true,force:true}); }
    }
    const match = url.pathname.match(new RegExp("^/preview/([0-9a-f-]{36})$", "i"));
    if (req.method === "GET" && match) {
      const jobId = match[1]; const record = await loadJob(jobId);
      if (!record || record.status !== "preview_ready" || !record.previewPath) return send(res,404,{error:"Preview not found"});
      const bytes = await readFile(record.previewPath);
      res.writeHead(200, { "content-type":"video/mp4", "content-length":bytes.length, "cache-control":"private, no-store", "x-content-type-options":"nosniff", "content-disposition":`inline; filename="${jobId}-preview.mp4"` });
      return res.end(bytes);
    }
    if (req.method === "POST" && match) {
      const payload = await body(req);
      const record = await loadJob(match[1]);
      if (!record?.manifest) return send(res,404,{error:"Original render manifest is unavailable"});
      const nextManifest = payload.manifest && typeof payload.manifest === "object" ? payload.manifest : record.manifest;
      const queued = await queueRender(match[1], nextManifest, payload.edits || {}, 0, true);
      return send(res,202,{jobId:match[1],status:queued?.status || "queued",dispatchOutcomeUnknown:queued?.dispatchOutcomeUnknown || false,executionMode:CLOUD_RUN_JOBS_MODE ? "cloud-run-jobs" : "local"});
    }
    return send(res,404,{error:"Not found"});
  } catch (error) {
    console.error(JSON.stringify({ event: "renderer_request_failed", requestId, method: req.method, path: requestUrl.pathname, error: error instanceof Error ? error.message : "unknown error" }));
    return send(res,400,{error:error instanceof Error ? error.message : "Render failed", requestId});
  }
});
await mkdir(DATA_DIR, { recursive: true });
await mkdir(JOBS_DIR, { recursive: true });
if (process.env.RENDER_JOB_ID) {
  try { await runRenderWorker(process.env.RENDER_JOB_ID); }
  catch (error) { process.stderr.write(`render worker failed: ${error instanceof Error ? error.message : "unknown error"}\n`); process.exitCode = 1; }
} else {
  if (CLOUD_RUN_JOBS_MODE && (!CLOUD_RUN_PROJECT || !CLOUD_RUN_LOCATION || !RENDERER_JOB_NAME)) throw new Error("Cloud Run Jobs mode requires CLOUD_RUN_PROJECT, CLOUD_RUN_LOCATION, and RENDERER_JOB_NAME.");
  for (const filename of await readdir(JOBS_DIR)) {
    if (!filename.endsWith(".json")) continue;
    try {
      const jobId = filename.slice(0, -5);
      const record = JSON.parse(await readFile(path.join(JOBS_DIR, filename), "utf8"));
      // Cloud Run Job executions are independent of dispatcher instances.
      // Never mark their shared records failed merely because this HTTP service
      // restarted; the worker owns the terminal state in Jobs mode.
      if (!CLOUD_RUN_JOBS_MODE && (record.status === "queued" || record.status === "rendering")) {
        record.status = "failed";
        record.error = "Render was interrupted by a renderer restart; submit the render again.";
        record.updatedAt = new Date().toISOString();
        await writeFile(path.join(JOBS_DIR, filename), JSON.stringify(record), "utf8");
      }
      jobs.set(jobId, record);
    } catch { /* Ignore an invalid job index entry; other jobs remain available. */ }
  }
  app.listen(PORT, "0.0.0.0", () => process.stdout.write(`renderer listening on ${PORT}\n`));
}

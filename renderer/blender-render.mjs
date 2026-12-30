import { spawn } from "node:child_process";
import { mkdir, writeFile, stat, open, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveMotionClip, validateMotionCues, validatePropInteractions } from "./motion-library.mjs";
import { resolveRigProfile } from "./rig-library.mjs";
import { normalizeAssetProvenance, summarizeAssetRights } from "./asset-provenance.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ACTIONS = new Set(["idle","wave","talk","walk","run","jump","dance","point","turn","sit"]);
const EXPRESSIONS = new Set(["happy","sad","surprised","angry","thinking","neutral"]);

export function validateBlenderScene(scene, options = {}) {
  if (!scene || typeof scene !== "object" || Array.isArray(scene)) throw new TypeError("Blender scene must be an object.");
  if (!scene.character || typeof scene.character !== "object" || Array.isArray(scene.character)) throw new Error("Blender scene requires a character specification.");
  const name = typeof scene.character.name === "string" ? scene.character.name.trim() : "";
  if (!name || name.length > 80) throw new Error("Blender character name must contain 1 to 80 characters.");
  const action = scene.action ?? "idle";
  const expression = scene.expression ?? "happy";
  if (!ACTIONS.has(action)) throw new Error("Unsupported Blender character action.");
  if (!EXPRESSIONS.has(expression)) throw new Error("Unsupported Blender character expression.");
  if (scene.cameraMovement !== undefined && !["automatic","static","slow-pan","push-in","tracking"].includes(scene.cameraMovement)) throw new Error("Unsupported Blender camera movement.");
  const leadActorId = typeof scene.character.id === "string" ? scene.character.id : "lead";
  if (!/^[a-z0-9_-]{1,64}$/i.test(leadActorId)) throw new Error("Blender lead character ID is invalid.");
  if (scene.cameraCues !== undefined && (!Array.isArray(scene.cameraCues) || scene.cameraCues.length > 32)) throw new Error("Blender camera cues must be an array of at most 32 entries.");
  if (scene.actors !== undefined && (!Array.isArray(scene.actors) || scene.actors.length > 3)) throw new Error("A Blender scene supports an array of up to three additional cast members.");
  if (scene.handCues !== undefined && (!Array.isArray(scene.handCues) || scene.handCues.length > 64)) throw new Error("Blender hand cues must be an array of at most 64 entries.");
  if (scene.expressionCues !== undefined && (!Array.isArray(scene.expressionCues) || scene.expressionCues.length > 64)) throw new Error("Blender expression cues must be an array of at most 64 entries.");
  if (scene.armTargets !== undefined && (!Array.isArray(scene.armTargets) || scene.armTargets.length > 64)) throw new Error("Blender arm IK targets must be an array of at most 64 entries.");
  if (scene.legTargets !== undefined && (!Array.isArray(scene.legTargets) || scene.legTargets.length > 64)) throw new Error("Blender leg IK targets must be an array of at most 64 entries.");
  const cameraCues = Array.isArray(scene.cameraCues) ? scene.cameraCues.map(cue => {
    if (!cue || !["wide","medium","close-up","over-shoulder","orbit","tracking"].includes(cue.shot) ||
        !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
        cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > Number(options.durationSeconds ?? scene.durationSeconds)) {
      throw new Error("Blender camera cue is invalid or outside the scene duration.");
    }
    const blendSeconds = cue.blendSeconds === undefined ? 0.25 : cue.blendSeconds;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Blender camera cue blendSeconds must fit inside the cue.");
    const targetActorId = cue.targetActorId === undefined ? "" : String(cue.targetActorId);
    if (targetActorId && !/^[a-z0-9_-]{1,64}$/i.test(targetActorId)) throw new Error("Blender camera cue target actor ID is invalid.");
    return { shot: cue.shot, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds, targetActorId: targetActorId === leadActorId ? "lead" : targetActorId };
  }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
  for (let index = 1; index < cameraCues.length; index += 1) {
    if (cameraCues[index].startSeconds < cameraCues[index - 1].endSeconds) {
      throw new Error("Blender camera cues must not overlap; use one shot cue per time range.");
    }
  }
  if (scene.cameraPathCues !== undefined && (!Array.isArray(scene.cameraPathCues) || scene.cameraPathCues.length > 12)) throw new Error("Blender camera path cues must be an array of at most twelve entries.");
  const cameraPathCues = Array.isArray(scene.cameraPathCues) ? scene.cameraPathCues.map(cue => {
    if (!cue || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) || cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > Number(options.durationSeconds ?? scene.durationSeconds) || !Array.isArray(cue.waypoints) || cue.waypoints.length < 2 || cue.waypoints.length > 12) throw new Error("Blender camera path cue is invalid or outside the scene duration.");
    const waypoints = cue.waypoints.map(point => {
      if (!point || ![point.x, point.y, point.z, point.targetX, point.targetY, point.targetZ].every(Number.isFinite) || Math.abs(point.x) > 20 || Math.abs(point.y) > 20 || point.z < 0.2 || point.z > 20 || Math.abs(point.targetX) > 20 || Math.abs(point.targetY) > 20 || Math.abs(point.targetZ) > 20) throw new Error("Blender camera path waypoint is outside supported bounds.");
      const zoom = point.zoom === undefined ? 1 : point.zoom;
      if (!Number.isFinite(zoom) || zoom < 0.65 || zoom > 1.6) throw new Error("Blender camera path zoom must be between 0.65 and 1.6.");
      return { x: point.x, y: point.y, z: point.z, targetX: point.targetX, targetY: point.targetY, targetZ: point.targetZ, zoom };
    });
    const blendSeconds = cue.blendSeconds === undefined ? 0.3 : cue.blendSeconds;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Blender camera path blendSeconds must fit inside the cue.");
    return { startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds, waypoints };
  }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
  for (let index = 1; index < cameraPathCues.length; index += 1) if (cameraPathCues[index].startSeconds < cameraPathCues[index - 1].endSeconds) throw new Error("Blender camera path cues must not overlap.");
  const durationSeconds = Number(options.durationSeconds ?? scene.durationSeconds);
  const width = Number(options.width ?? 1280);
  const height = Number(options.height ?? 720);
  const fps = Number(options.fps ?? 24);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) throw new Error("Blender scene duration must be greater than 0 and no more than 30 seconds.");
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 1920 || height > 1920) throw new Error("Blender render dimensions must be within 320x180 and 1920x1920.");
  if (![24,30].includes(fps)) throw new Error("Blender frame rate must be 24 or 30.");
  const motionProfile = resolveMotionClip(action, scene.motionProfile ?? {});
  const rigInput = scene.rigProfile ?? scene.character.rigProfile ?? "stylized";
  const rigProfile = typeof rigInput === "string" ? resolveRigProfile(rigInput) : resolveRigProfile(rigInput?.name ?? "stylized", rigInput);
  const assetProvenance = normalizeAssetProvenance(scene.assetProvenance ?? scene.character.assetProvenance ?? []);
  const assetRights = summarizeAssetRights(assetProvenance);
  if (assetRights.unknownLicenseCount > 0 || assetRights.commercialUseBlocked || assetRights.derivativesBlocked || assetRights.staleVerificationCount > 0) throw new Error("3D render blocked: every external asset must have current, verified commercial and derivative-use rights.");
  const particleEffect = scene.particleEffect ?? "none";
  if (!["none","magic","sparkles","dust","rain"].includes(particleEffect)) throw new Error("Unsupported Blender particle effect.");
  const lookPreset = scene.lookPreset ?? "cinematic";
  if (!["cinematic","warm","night","magic","studio","dramatic","softbox","golden-hour"].includes(lookPreset)) throw new Error("Unsupported Blender lighting preset.");
  const motionCues = validateMotionCues(scene.motionCues, durationSeconds);
  const propInteractions = validatePropInteractions(scene.propInteractions, durationSeconds).map(item => ({ ...item, actorId: item.actorId === leadActorId ? "lead" : item.actorId }));
  const armTargets = Array.isArray(scene.armTargets) ? scene.armTargets.map(cue => {
    if (!cue || typeof cue.actorId !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(cue.actorId) ||
        !["left","right"].includes(cue.hand) || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
        cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds ||
        !Number.isFinite(cue.targetX) || cue.targetX < -4 || cue.targetX > 4 ||
        !Number.isFinite(cue.targetZ) || cue.targetZ < 0.25 || cue.targetZ > 4.8) {
      throw new Error("Blender arm IK target is invalid or outside the scene bounds.");
    }
    const blendSeconds = cue.blendSeconds === undefined ? 0.2 : cue.blendSeconds;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Blender arm IK blendSeconds must fit inside the cue.");
    if ((cue.poleX !== undefined && (!Number.isFinite(cue.poleX) || cue.poleX < -5 || cue.poleX > 5)) || (cue.poleZ !== undefined && (!Number.isFinite(cue.poleZ) || cue.poleZ < 0 || cue.poleZ > 6)) || ((cue.poleX === undefined) !== (cue.poleZ === undefined))) throw new Error("Blender arm IK pole vector must include bounded poleX and poleZ together.");
    return { actorId: cue.actorId === leadActorId ? "lead" : cue.actorId, hand: cue.hand, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds, targetX: cue.targetX, targetZ: cue.targetZ, ...(cue.poleX === undefined ? {} : { poleX: cue.poleX, poleZ: cue.poleZ }) };
  }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
  const armTargetEnds = new Map();
  for (const cue of armTargets) {
    const key = cue.actorId + ":" + cue.hand;
    const previousEnd = armTargetEnds.get(key) ?? -Infinity;
    if (cue.startSeconds < previousEnd) throw new Error("Blender arm IK targets for the same hand must not overlap.");
    armTargetEnds.set(key, Math.max(previousEnd, cue.endSeconds));
  }
  const legTargets = Array.isArray(scene.legTargets) ? scene.legTargets.map(cue => {
    if (!cue || typeof cue.actorId !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(cue.actorId) ||
        !["left","right"].includes(cue.leg) || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
        cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds ||
        !Number.isFinite(cue.targetY) || cue.targetY < -3 || cue.targetY > 3 ||
        !Number.isFinite(cue.targetZ) || cue.targetZ < 0.08 || cue.targetZ > 3.5) {
      throw new Error("Blender leg IK target is invalid or outside the scene bounds.");
    }
    const blendSeconds = cue.blendSeconds === undefined ? 0.2 : cue.blendSeconds;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Blender leg IK blendSeconds must fit inside the cue.");
    if ((cue.poleY !== undefined && (!Number.isFinite(cue.poleY) || cue.poleY < -5 || cue.poleY > 5)) || (cue.poleZ !== undefined && (!Number.isFinite(cue.poleZ) || cue.poleZ < 0 || cue.poleZ > 6)) || ((cue.poleY === undefined) !== (cue.poleZ === undefined))) throw new Error("Blender leg IK pole vector must include bounded poleY and poleZ together.");
    return { actorId: cue.actorId === leadActorId ? "lead" : cue.actorId, leg: cue.leg, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds, targetY: cue.targetY, targetZ: cue.targetZ, ...(cue.poleY === undefined ? {} : { poleY: cue.poleY, poleZ: cue.poleZ }) };
  }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
  const legTargetEnds = new Map();
  for (const cue of legTargets) {
    const key = cue.actorId + ":" + cue.leg;
    const previousEnd = legTargetEnds.get(key) ?? -Infinity;
    if (cue.startSeconds < previousEnd) throw new Error("Blender leg IK targets for the same leg must not overlap.");
    legTargetEnds.set(key, Math.max(previousEnd, cue.endSeconds));
  }
  const handCues = Array.isArray(scene.handCues) ? scene.handCues.map(cue => {
    if (!cue || typeof cue.actorId !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(cue.actorId) ||
        !["left","right"].includes(cue.hand) || !["open","fist","point","grip","pinch","wave"].includes(cue.pose) ||
        !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
        cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds) {
      throw new Error("Blender hand cue is invalid or outside the scene duration.");
    }
    const blendSeconds = cue.blendSeconds === undefined ? 0.18 : cue.blendSeconds;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Blender hand cue blendSeconds must fit inside the cue.");
    const fingerCurls = cue.fingerCurls;
    if (fingerCurls !== undefined && (!Array.isArray(fingerCurls) || fingerCurls.length !== 5 || fingerCurls.some(value => !Number.isFinite(value) || value < 0 || value > 1))) throw new Error("Hand cue fingerCurls must contain five values between 0 and 1.");
    const fingerSpread = cue.fingerSpread === undefined ? 1 : cue.fingerSpread;
    if (!Number.isFinite(fingerSpread) || fingerSpread < 0 || fingerSpread > 1) throw new Error("Hand cue fingerSpread must be between 0 and 1.");
    return { actorId: cue.actorId === leadActorId ? "lead" : cue.actorId, hand: cue.hand, pose: cue.pose, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds, fingerSpread, ...(fingerCurls ? { fingerCurls } : {}) };
  }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
  const expressionCues = Array.isArray(scene.expressionCues) ? scene.expressionCues.map(cue => {
    if (!cue || !["happy","sad","surprised","angry","thinking","neutral"].includes(cue.expression) ||
        !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
        cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds) {
      throw new Error("Blender expression cue is invalid or outside the scene duration.");
    }
    const blendSeconds = cue.blendSeconds === undefined ? 0.2 : cue.blendSeconds;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Blender expression cue blendSeconds must fit inside the cue.");
    return { expression: cue.expression, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds };
  }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
  const actorIds = new Set(["lead", leadActorId]);
  const actors = Array.isArray(scene.actors) ? scene.actors.map((actor, index) => {
    if (!actor || typeof actor !== "object" || typeof actor.id !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(actor.id) || actorIds.has(actor.id)) throw new Error("3D cast member IDs must be valid and unique.");
    actorIds.add(actor.id);
    const action = actor.action ?? "idle";
    const expression = actor.expression ?? "happy";
    if (!ACTIONS.has(action)) throw new Error("Unsupported 3D cast member action.");
    if (!EXPRESSIONS.has(expression)) throw new Error("Unsupported 3D cast member expression.");
    if (actor.actionCues !== undefined && (!Array.isArray(actor.actionCues) || actor.actionCues.length > 64)) throw new Error("3D cast action cues must be an array of at most 64 entries.");
    if (actor.mouthCues !== undefined && (!Array.isArray(actor.mouthCues) || actor.mouthCues.length > 1000)) throw new Error("3D cast mouth cues must be an array of at most 1000 entries.");
    if (actor.expressionCues !== undefined && (!Array.isArray(actor.expressionCues) || actor.expressionCues.length > 64)) throw new Error("3D cast expression cues must be an array of at most 64 entries.");
    const positionX = Number.isFinite(actor.positionX) ? Math.max(-4, Math.min(4, actor.positionX)) : (index % 2 === 0 ? -2.1 : 2.1);
    const scale = Number.isFinite(actor.scale) ? Math.max(0.55, Math.min(0.95, actor.scale)) : 0.78;
    const paletteInput = actor.palette && typeof actor.palette === "object" ? actor.palette : {};
    const palette = Object.fromEntries(["body","hair","clothing","accent"].filter(key => typeof paletteInput[key] === "string" && /^#[0-9a-f]{6}$/i.test(paletteInput[key])).map(key => [key, paletteInput[key]]));
    const dialogue = typeof actor.dialogue === "string" ? actor.dialogue.trim().slice(0, 1000) : "";
    const dialogueStartSeconds = Number.isFinite(actor.dialogueStartSeconds) ? Math.max(0, Math.min(durationSeconds, actor.dialogueStartSeconds)) : 0;
    const dialogueDurationSeconds = Number.isFinite(actor.dialogueDurationSeconds) ? Math.max(0.1, Math.min(durationSeconds, actor.dialogueDurationSeconds)) : Math.min(durationSeconds, Math.max(1, dialogue.length / 12));
    if (dialogueStartSeconds + dialogueDurationSeconds > durationSeconds + 0.001) throw new Error("3D cast dialogue timing exceeds the scene duration.");
    const actionCues = Array.isArray(actor.actionCues) ? actor.actionCues.map(cue => {
      if (!cue || !["idle","wave","talk","walk","run","jump","dance","point","turn","sit"].includes(cue.action) || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) || cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds) throw new Error("3D cast action cue is outside the scene duration.");
      const blendSeconds = cue.blendSeconds === undefined ? 0.22 : cue.blendSeconds;
      if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("3D cast action cue blendSeconds must fit inside the cue.");
      return { action: cue.action, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds };
    }).sort((a, b) => a.startSeconds - b.startSeconds) : [];
    const mouthCues = Array.isArray(actor.mouthCues) ? actor.mouthCues.map(cue => {
      if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0 || cue.end <= cue.start || cue.end > durationSeconds + 0.25 || !["A","B","C","D","E","F","G","H","X"].includes(cue.shape)) throw new Error("3D cast mouth cue is invalid.");
      return { start: cue.start, end: cue.end, shape: cue.shape };
    }) : [];
    const expressionCues = Array.isArray(actor.expressionCues) ? actor.expressionCues.map(cue => {
      if (!cue || !["happy","sad","surprised","angry","thinking","neutral"].includes(cue.expression) || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) || cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds) throw new Error("3D cast expression cue is invalid.");
      const blendSeconds = cue.blendSeconds === undefined ? 0.2 : cue.blendSeconds;
      if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("3D cast expression cue blendSeconds must fit inside the cue.");
      return { expression: cue.expression, startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds };
    }).sort((a,b) => a.startSeconds - b.startSeconds) : [];
    for (let cueIndex = 1; cueIndex < actionCues.length; cueIndex++) {
      if (actionCues[cueIndex - 1].endSeconds > actionCues[cueIndex].startSeconds) throw new Error("3D cast action cues must not overlap.");
    }
    for (let cueIndex = 1; cueIndex < expressionCues.length; cueIndex++) {
      if (expressionCues[cueIndex - 1].endSeconds > expressionCues[cueIndex].startSeconds) throw new Error("3D cast expression cues must not overlap.");
    }
    for (let cueIndex = 1; cueIndex < mouthCues.length; cueIndex++) {
      if (mouthCues[cueIndex - 1].end > mouthCues[cueIndex].start) throw new Error("3D cast mouth cues must not overlap.");
    }
    const actorRigInput = actor.rigProfile ?? rigProfile;
    const actorRigProfile = typeof actorRigInput === "string"
      ? resolveRigProfile(actorRigInput)
      : resolveRigProfile(actorRigInput?.name ?? rigProfile.name, actorRigInput);
    const gazeTarget = actor.gazeTarget === undefined ? "camera" : actor.gazeTarget;
    if (typeof gazeTarget !== "string" || !/^(camera|lead|[a-z0-9_-]{1,64})$/i.test(gazeTarget) || gazeTarget === actor.id) throw new Error("3D cast gazeTarget must be camera, lead or another cast member.");
    return { id: actor.id, action, expression, positionX, scale, palette, rigProfile: actorRigProfile, gazeTarget, dialogue, dialogueStartSeconds, dialogueDurationSeconds, actionCues, mouthCues, expressionCues };
  }) : [];
  if (actors.length > 3) throw new Error("A Blender scene supports up to four characters including the lead character.");
  const validActorTargets = new Set(["lead", ...actors.map(actor => actor.id)]);
  for (const cue of legTargets) if (!validActorTargets.has(cue.actorId)) throw new Error("Leg IK target references a character that is not present in this scene.");
  for (const actor of actors) if (actor.gazeTarget !== "camera" && !validActorTargets.has(actor.gazeTarget)) throw new Error("Cast gazeTarget references a character that is not present in this scene.");
  const leadGazeTarget = scene.leadGazeTarget === undefined ? "speaker" : scene.leadGazeTarget;
  if (typeof leadGazeTarget !== "string" || !/^(speaker|camera|[a-z0-9_-]{1,64})$/i.test(leadGazeTarget) || leadGazeTarget === "lead" || (leadGazeTarget !== "speaker" && leadGazeTarget !== "camera" && !validActorTargets.has(leadGazeTarget))) throw new Error("Lead gaze target must be speaker, camera or a character present in this scene.");
  const validCameraTargets = new Set(["lead", ...actors.map(actor => actor.id)]);
  for (const cue of cameraCues) {
    if (cue.targetActorId && !validCameraTargets.has(cue.targetActorId)) throw new Error("Camera cue targets a character that is not present in this scene.");
  }
  const validPropActors = new Set(["lead", ...actors.map(actor => actor.id)]);
  for (const interaction of propInteractions) {
    if (!validPropActors.has(interaction.actorId)) throw new Error("Prop interaction references an actor that is not present in this scene.");
  }
  for (const cue of handCues) if (!validPropActors.has(cue.actorId)) throw new Error("Hand cue references an actor that is not present in this scene.");
  for (const cue of armTargets) if (!validPropActors.has(cue.actorId)) throw new Error("Arm IK target references an actor that is not present in this scene.");
  for (const cue of legTargets) if (!validPropActors.has(cue.actorId)) throw new Error("Leg IK target references an actor that is not present in this scene.");
  const propGripCurls = {
    ball: [0.88, 0.84, 0.80, 0.76, 0.68],
    box: [0.78, 0.72, 0.68, 0.64, 0.62],
    book: [0.54, 0.24, 0.24, 0.24, 0.46],
    cup: [0.66, 0.56, 0.52, 0.48, 0.70],
    flower: [0.46, 0.20, 0.18, 0.18, 0.44],
    wand: [0.24, 0.08, 0.08, 0.08, 0.58],
    generic: [0.76, 0.74, 0.72, 0.70, 0.58]
  };
  const propHandCues = propInteractions.filter(item => ["grip","transfer","release"].includes(item.state)).map(item => ({
    actorId: item.actorId,
    hand: item.hand,
    pose: item.state === "release" ? "open" : "grip",
    startSeconds: item.startSeconds,
    endSeconds: item.endSeconds,
    blendSeconds: Math.min(0.12, (item.endSeconds - item.startSeconds) / 2),
    ...(item.state === "release" ? {} : { fingerCurls: propGripCurls[item.propType] ?? propGripCurls.generic })
  })).filter(autoCue => !handCues.some(cue =>
    cue.actorId === autoCue.actorId && cue.hand === autoCue.hand &&
    cue.startSeconds < autoCue.endSeconds && cue.endSeconds > autoCue.startSeconds
  ));
  const resolvedHandCues = [...handCues, ...propHandCues].sort((a,b) => a.startSeconds - b.startSeconds);
  const palette = scene.character.palette ?? {};
  const color = (value, fallback) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return {
    name, action, expression, durationSeconds, width, height, fps, motionProfile, motionCues, propInteractions, armTargets, legTargets, handCues: resolvedHandCues, expressionCues, cameraCues, cameraPathCues, rigProfile, leadGazeTarget, lookPreset, particleEffect, assetProvenance, assetRights, actors,
    colors: {
      skin: color(palette.body, "#d9a06c"),
      hair: color(palette.hair, "#342b2a"),
      clothes: color(palette.clothing, "#4e79a7"),
      accent: color(palette.accent, "#f0c45b"),
      background: color(palette.background, "#8fc9e8"),
      eyes: color(scene.character.appearance?.eyeColor, "#292525")
    },
    environment: ["meadow","forest","city","space","beach","room","mountain"].includes(scene.background?.environment) ? scene.background.environment : "meadow",
    lookPreset: ["cinematic","warm","night","magic","studio","dramatic","softbox","golden-hour"].includes(scene.lookPreset) ? scene.lookPreset : "cinematic",
    particleEffect: ["none","magic","sparkles","dust","rain"].includes(scene.particleEffect) ? scene.particleEffect : "none",
    renderFx: (() => {
      const fx = scene.renderFx && typeof scene.renderFx === "object" && !Array.isArray(scene.renderFx) ? scene.renderFx : {};
      const terrain = fx.terrain && typeof fx.terrain === "object" && !Array.isArray(fx.terrain) ? fx.terrain : {};
      const grade = fx.colorGrade && typeof fx.colorGrade === "object" && !Array.isArray(fx.colorGrade) ? fx.colorGrade : {};
      const detail = fx.materialDetail && typeof fx.materialDetail === "object" && !Array.isArray(fx.materialDetail) ? fx.materialDetail : {};
      const quality = fx.renderQuality && typeof fx.renderQuality === "object" && !Array.isArray(fx.renderQuality) ? fx.renderQuality : {};
      const ao = fx.ambientOcclusion && typeof fx.ambientOcclusion === "object" && !Array.isArray(fx.ambientOcclusion) ? fx.ambientOcclusion : {};
      const particles = fx.particles && typeof fx.particles === "object" && !Array.isArray(fx.particles) ? fx.particles : {};
      const bounded = (value, fallback, min, max) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
      const localPath = value => typeof value === "string" && value.trim() ? value.trim().slice(0, 1024) : undefined;
      return {
        motionBlur: fx.motionBlur !== false,
        motionBlurShutter: bounded(fx.motionBlurShutter, 0.35, 0, 1),
        useHdri: fx.useHdri !== false,
        hdriStrength: bounded(fx.hdriStrength, 0.8, 0, 5),
        hdriRotation: bounded(fx.hdriRotation, 0, -360, 360),
        softShadowScale: bounded(fx.softShadowScale, 1, 0.25, 3),
        hdriPath: fx.useHdri === false ? undefined : (localPath(fx.hdriPath) ?? localPath(process.env.BLENDER_HDRI_PATH)),
        materialDetail: {
          scale: bounded(detail.scale, 1, 0.25, 3),
          normalStrength: bounded(detail.normalStrength, 1, 0, 2),
          roughnessVariation: bounded(detail.roughnessVariation, 0.18, 0, 0.5),
          normalMapPath: localPath(detail.normalMapPath),
          normalMapStrength: bounded(detail.normalMapStrength, 1, 0, 2),
          roughnessMapPath: localPath(detail.roughnessMapPath)
        },
        renderQuality: {
          samples: Number.isInteger(quality.samples) ? Math.max(12, Math.min(128, quality.samples)) : 32,
          denoise: quality.denoise !== false,
          adaptiveSampling: quality.adaptiveSampling !== false,
          noiseThreshold: bounded(quality.noiseThreshold, 0.02, 0.005, 0.1)
        },
        ambientOcclusion: {
          strength: bounded(ao.strength, 0.18, 0, 0.65),
          distance: bounded(ao.distance, 0.35, 0.02, 2)
        },
        particles: {
          count: Number.isInteger(particles.count) ? Math.max(4, Math.min(100, particles.count)) : 24,
          speed: bounded(particles.speed, 1, 0.1, 4),
          wind: bounded(particles.wind, 0, -2, 2),
          drag: bounded(particles.drag, 0.8, 0, 3),
          restitution: bounded(particles.restitution, 0.28, 0, 0.9)
        },
        volumetricDensity: bounded(fx.volumetricDensity, 0, 0, 0.08),
        volumetricAnisotropy: bounded(fx.volumetricAnisotropy, 0.25, -0.8, 0.8),
        volumetricEmission: bounded(fx.volumetricEmission, 0, 0, 2),
        terrain: { enabled: terrain.enabled === true, strength: bounded(terrain.strength, 0.18, 0, 1.5), scale: bounded(terrain.scale, 2.4, 0.15, 8), detail: Number.isInteger(terrain.detail) ? Math.max(0, Math.min(6, terrain.detail)) : 4, ridged: terrain.ridged !== false },
        suspension: (() => { const value = fx.suspension && typeof fx.suspension === "object" && !Array.isArray(fx.suspension) ? fx.suspension : {}; return { enabled: value.enabled === true, stiffness: bounded(value.stiffness, 28, 4, 80), damping: bounded(value.damping, 6.5, 0.2, 18), wheelBase: bounded(value.wheelBase, 2.2, 1.2, 4), trackWidth: bounded(value.trackWidth, 1.35, 0.8, 2.5), travel: bounded(value.travel, 0.18, 0.04, 0.35) }; })(),
        colorGrade: {
          look: typeof grade.look === "string" ? grade.look.slice(0, 64) : "AgX - Medium High Contrast",
          exposure: bounded(grade.exposure, 0, -3, 3),
          gamma: bounded(grade.gamma, 1, 0.8, 1.2)
        }
      };
    })(),
    cameraMovement: ["automatic","static","slow-pan","push-in","tracking"].includes(scene.cameraMovement) ? scene.cameraMovement : "automatic",
    cameraSpec: {
      zoom: Number.isFinite(scene.cameraSpec?.zoom) ? Math.max(1, Math.min(1.5, scene.cameraSpec.zoom)) : 1,
      offsetX: Number.isFinite(scene.cameraSpec?.offsetX) ? Math.max(-300, Math.min(300, scene.cameraSpec.offsetX)) : 0,
      offsetY: Number.isFinite(scene.cameraSpec?.offsetY) ? Math.max(-150, Math.min(150, scene.cameraSpec.offsetY)) : 0
    },
    mouthCues: (() => {
      const cues = Array.isArray(scene.mouthCues) ? scene.mouthCues : [];
      if (cues.length > 1000) throw new Error("Blender mouth cue count cannot exceed 1000.");
      return cues.map(cue => {
        if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0 || cue.end <= cue.start || cue.end > durationSeconds + 0.25 || !["A","B","C","D","E","F","G","H","X"].includes(cue.shape)) throw new Error("Blender mouth cue is invalid.");
        return { start: cue.start, end: cue.end, shape: cue.shape };
      });
    })(),
    seed: Number.isInteger(scene.seed) ? scene.seed : 17
  };
}

function run(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"], env: process.env });
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) { settled = true; reject(new Error("Blender render exceeded its time budget.")); }
    }, timeoutMs);
    child.stderr.on("data", chunk => {
      stderr += chunk.toString();
      if (stderr.length > 16000) stderr = stderr.slice(-16000);
    });
    child.on("error", error => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(new Error("Unable to start Blender: " + error.message)); }
    });
    child.on("close", code => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) return resolve();
      reject(new Error("Blender exited " + code + ": " + stderr.slice(-5000)));
    });
  });
}

export async function renderBlenderScene({ scene, durationSeconds, width, height, fps = 24, workDir, timeoutMs = 900000 }) {
  const config = validateBlenderScene(scene, { durationSeconds, width, height, fps });
  if (typeof workDir !== "string" || !path.isAbsolute(workDir)) throw new Error("Blender work directory must be an absolute path.");
  const outputDir = path.join(workDir, "blender-frames");
  await mkdir(outputDir, { recursive: true });
  // Retries must not reuse trailing frames from an earlier longer render.
  const existingFrames = await readdir(outputDir);
  await Promise.all(existingFrames
    .filter(name => /^frame-\d{4}\.png$/.test(name))
    .map(name => unlink(path.join(outputDir, name))));
  const configPath = path.join(workDir, "blender-scene.json");
  await writeFile(configPath, JSON.stringify({ ...config, outputDir }), { mode: 0o600 });
  const scriptPath = process.env.BLENDER_SCENE_SCRIPT || path.join(ROOT, "blender_scene.py");
  const scriptStat = await stat(scriptPath).catch(() => null);
  if (!scriptStat || !scriptStat.isFile()) throw new Error("Blender scene script is missing or is not a regular file in the renderer image.");
  await run(process.env.BLENDER_BIN || "blender", [
    "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", scriptPath, "--", configPath
  ], timeoutMs);
  // Keep frame-count math identical to blender_scene.py, which enforces
  // a minimum of two frames even for very short valid scene durations.
  const expectedFrames = Math.max(2, Math.ceil(config.durationSeconds * config.fps));
  for (let frameIndex = 0; frameIndex < expectedFrames; frameIndex += 1) {
    const framePath = path.join(outputDir, "frame-" + String(frameIndex).padStart(4, "0") + ".png");
    let frameStat;
    try {
      frameStat = await stat(framePath);
    } catch {
      throw new Error("Blender did not produce expected frame " + frameIndex + " of " + expectedFrames + ".");
    }
    if (!frameStat.isFile() || frameStat.size < 128) {
      throw new Error("Blender produced an empty or invalid PNG frame at index " + frameIndex + ".");
    }
    const header = Buffer.alloc(24);
    const frameHandle = await open(framePath, "r");
    let headerBytesRead = 0;
    try {
      const headerResult = await frameHandle.read(header, 0, header.length, 0);
      headerBytesRead = headerResult.bytesRead;
    } finally {
      await frameHandle.close();
    }
    const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (headerBytesRead < 24 || !pngSignature.every((byte, offset) => header[offset] === byte) ||
        header.toString("ascii", 12, 16) !== "IHDR") {
      throw new Error("Blender frame " + frameIndex + " is not a valid PNG image.");
    }
    const frameWidth = header.readUInt32BE(16);
    const frameHeight = header.readUInt32BE(20);
    if (frameWidth !== config.width || frameHeight !== config.height) {
      throw new Error("Blender frame " + frameIndex + " has unexpected dimensions " +
        frameWidth + "x" + frameHeight + "; expected " + config.width + "x" + config.height + ".");
    }
  }
  return { framePattern: path.join(outputDir, "frame-%04d.png"), frameCount: expectedFrames, outputDir };
}

const ACTIONS = Object.freeze({
  idle:  { duration: 2.4, loop: true,  rootMotion: false, gaitHz: 0.0, armSwing: 0.08, legSwing: 0.0 },
  walk:  { duration: 1.2, loop: true,  rootMotion: true,  gaitHz: 1.8, armSwing: 0.42, legSwing: 0.52 },
  run:   { duration: 0.72,loop: true,  rootMotion: true,  gaitHz: 3.2, armSwing: 0.68, legSwing: 0.82 },
  dance: { duration: 2.0, loop: true,  rootMotion: false, gaitHz: 1.0, armSwing: 0.78, legSwing: 0.48 },
  jump:  { duration: 1.1, loop: false, rootMotion: true,  gaitHz: 1.5, armSwing: 0.72, legSwing: 0.36 },
  sit:   { duration: 1.0, loop: false, rootMotion: false, gaitHz: 0.0, armSwing: 0.12, legSwing: 0.0 },
  wave:  { duration: 1.6, loop: true,  rootMotion: false, gaitHz: 0.0, armSwing: 0.85, legSwing: 0.0 },
  talk:  { duration: 1.0, loop: true,  rootMotion: false, gaitHz: 0.0, armSwing: 0.22, legSwing: 0.0 },
  point: { duration: 1.0, loop: false, rootMotion: false, gaitHz: 0.0, armSwing: 0.35, legSwing: 0.0 },
  turn:  { duration: 1.4, loop: false, rootMotion: false, gaitHz: 0.0, armSwing: 0.18, legSwing: 0.12 }
});

const PROP_TYPES = new Set(["book","ball","box","cup","flower","wand","generic"]);
const CONTACT_STATES = new Set(["approach","reach","touch","grip","transfer","release"]);
const BLEND_CURVES = new Set(["smoothstep","smootherstep"]);

export function listMotionClips() {
  return Object.entries(ACTIONS).map(([name, profile]) => ({ name, ...profile }));
}

export function resolveMotionClip(name, overrides = {}) {
  if (typeof name !== "string" || !Object.hasOwn(ACTIONS, name)) throw new Error("Unsupported reusable motion clip.");
  const base = ACTIONS[name];
  const speed = Number.isFinite(overrides.speed) ? Math.max(0.5, Math.min(2, overrides.speed)) : 1;
  const intensity = Number.isFinite(overrides.intensity) ? Math.max(0, Math.min(1.5, overrides.intensity)) : 1;
  return { name, ...base, duration: Number((base.duration / speed).toFixed(3)), speed, intensity };
}

export function validateMotionCues(cues, durationSeconds) {
  if (cues === undefined) return [];
  if (!Array.isArray(cues) || cues.length > 64) throw new Error("Motion cues must contain no more than 64 entries.");
  const normalized = cues.map(cue => {
    if (!cue || typeof cue !== "object" || !Object.hasOwn(ACTIONS, cue.action) ||
        !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
        cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > durationSeconds ||
        (cue.speed !== undefined && (!Number.isFinite(cue.speed) || cue.speed < 0.5 || cue.speed > 2)) ||
        (cue.intensity !== undefined && (!Number.isFinite(cue.intensity) || cue.intensity < 0 || cue.intensity > 1.5))) {
      throw new Error("Motion cue is invalid or outside the scene duration.");
    }
    const blendSeconds = cue.blendSeconds === undefined ? 0.22 : cue.blendSeconds;
    const blendCurve = cue.blendCurve === undefined ? "smoothstep" : cue.blendCurve;
    if (!Number.isFinite(blendSeconds) || blendSeconds < 0 || blendSeconds > 1 || blendSeconds * 2 > cue.endSeconds - cue.startSeconds) throw new Error("Motion cue blendSeconds must be between 0 and 1 and fit inside the cue.");
    if (!BLEND_CURVES.has(blendCurve)) throw new Error("Motion cue blendCurve must be smoothstep or smootherstep.");
    return { startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, blendSeconds, blendCurve, ...resolveMotionClip(cue.action, cue) };
  }).sort((a,b) => a.startSeconds - b.startSeconds);
  for (let index = 1; index < normalized.length; index += 1) {
    if (normalized[index].startSeconds < normalized[index - 1].endSeconds) throw new Error("Motion cue windows must not overlap; use explicit adjacent transitions.");
  }
  return normalized;
}

export function validatePropInteractions(items, durationSeconds) {
  if (items === undefined) return [];
  if (!Array.isArray(items) || items.length > 16) throw new Error("A scene may contain no more than 16 prop interactions.");
  const propTypes = new Map();
  const normalized = items.map(item => {
    if (!item || typeof item !== "object" || typeof item.actorId !== "string" ||
        !/^[a-z0-9_-]{1,64}$/i.test(item.actorId) || typeof item.propId !== "string" ||
        !/^[a-z0-9_-]{1,64}$/i.test(item.propId) || !PROP_TYPES.has(item.propType) ||
        !CONTACT_STATES.has(item.state) || !Number.isFinite(item.startSeconds) ||
        !Number.isFinite(item.endSeconds) || item.startSeconds < 0 ||
        item.endSeconds <= item.startSeconds || item.endSeconds > durationSeconds) {
      throw new Error("Prop interaction is invalid or outside the scene duration.");
    }
    const previousType = propTypes.get(item.propId);
    if (previousType && previousType !== item.propType) throw new Error("A prop ID cannot change type within one scene.");
    propTypes.set(item.propId, item.propType);
    const gripOffset = item.gripOffset === undefined ? [0, 0, 0] : item.gripOffset;
    const gripRotation = item.gripRotation === undefined ? [0, 0, 0] : item.gripRotation;
    const restitution = item.restitution === undefined ? 0.34 : item.restitution;
    const friction = item.friction === undefined ? 0.22 : item.friction;
    if (!Number.isFinite(restitution) || restitution < 0 || restitution > 0.9 || !Number.isFinite(friction) || friction < 0 || friction > 0.9) throw new Error("Prop restitution and friction must be between 0 and 0.9.");
    if (!Array.isArray(gripOffset) || gripOffset.length !== 3 || gripOffset.some(value => !Number.isFinite(value) || value < -0.5 || value > 0.5)) throw new Error("Prop gripOffset must contain three bounded local-space values.");
    if (!Array.isArray(gripRotation) || gripRotation.length !== 3 || gripRotation.some(value => !Number.isFinite(value) || value < -Math.PI || value > Math.PI)) throw new Error("Prop gripRotation must contain three bounded radians values.");
    return { actorId: item.actorId, propId: item.propId, propType: item.propType, state: item.state,
      startSeconds: item.startSeconds, endSeconds: item.endSeconds,
      hand: item.hand === "left" ? "left" : "right", gripOffset: [...gripOffset], gripRotation: [...gripRotation], restitution, friction };
  }).sort((a,b) => a.startSeconds - b.startSeconds);
  const heldByProp = new Map(), lastEndByProp = new Map();
  for (const item of normalized) {
    const lastEnd = lastEndByProp.get(item.propId);
    if (lastEnd !== undefined && item.startSeconds < lastEnd) throw new Error("Prop interaction windows for one prop cannot overlap.");
    lastEndByProp.set(item.propId, item.endSeconds);
    const holder = heldByProp.get(item.propId) ?? null;
    if (item.state === "approach" || item.state === "reach" || item.state === "touch") {
      if (holder) throw new Error("A held prop cannot approach or reach another hand before transfer or release.");
    } else if (item.state === "grip") {
      if (holder) throw new Error("A held prop must transfer or release before another grip.");
      heldByProp.set(item.propId, item.actorId);
    } else if (item.state === "transfer") {
      if (!holder || holder === item.actorId) throw new Error("A prop transfer requires a current holder and a different receiving actor.");
      heldByProp.set(item.propId, item.actorId);
    } else if (item.state === "release") {
      if (holder !== item.actorId) throw new Error("Only the current prop holder can release it.");
      heldByProp.delete(item.propId);
    }
  }
  return normalized;
}

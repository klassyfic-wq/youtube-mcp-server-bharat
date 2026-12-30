const PROFILES = Object.freeze({
  stylized: Object.freeze({ headScale: 1.0, torsoScale: 1.0, shoulderWidth: 1.0, hipWidth: 1.0, armLength: 1.0, legLength: 1.0, handScale: 1.0 }),
  chibi: Object.freeze({ headScale: 1.24, torsoScale: 0.92, shoulderWidth: 0.92, hipWidth: 0.88, armLength: 0.88, legLength: 0.84, handScale: 1.12 }),
  heroic: Object.freeze({ headScale: 0.90, torsoScale: 1.12, shoulderWidth: 1.18, hipWidth: 1.12, armLength: 1.08, legLength: 1.10, handScale: 1.04 }),
  athletic: Object.freeze({ headScale: 0.94, torsoScale: 1.08, shoulderWidth: 1.22, hipWidth: 1.16, armLength: 1.06, legLength: 1.08, handScale: 1.02 }),
  "long-limbed": Object.freeze({ headScale: 0.88, torsoScale: 0.96, shoulderWidth: 0.98, hipWidth: 0.94, armLength: 1.28, legLength: 1.30, handScale: 0.98 }),
  miniature: Object.freeze({ headScale: 1.32, torsoScale: 0.82, shoulderWidth: 0.82, hipWidth: 0.82, armLength: 0.78, legLength: 0.76, handScale: 1.18 })
});

export function listRigProfiles() {
  return Object.entries(PROFILES).map(([name, values]) => ({ name, ...values }));
}

export function resolveRigProfile(name = "stylized", overrides = {}) {
  if (typeof name !== "string" || !Object.hasOwn(PROFILES, name)) throw new Error("Unsupported reusable Blender rig profile.");
  const base = PROFILES[name];
  const result = { name };
  for (const key of ["headScale", "torsoScale", "shoulderWidth", "hipWidth", "armLength", "legLength", "handScale"]) {
    const value = overrides[key] === undefined ? base[key] : overrides[key];
    if (!Number.isFinite(value) || value < 0.65 || value > 1.4) throw new Error("Rig profile " + key + " must be between 0.65 and 1.4.");
    result[key] = Number(value.toFixed(3));
  }
  return result;
}

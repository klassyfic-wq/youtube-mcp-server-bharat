test("cast gaze includes bounded deterministic micro-saccade detail", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def micro_saccade\(time_seconds, actor_seed\):/);
  assert.match(source, /actor_saccade = micro_saccade\(time_seconds, actor_index \+ 1\)/);
  assert.match(source, /actor_center_gaze \+ 0\.006 \* math\.sin\(time_seconds \* 1\.9\) \+ 0\.009 \* actor_saccade/);
  assert.match(source, /max\(-0\.055, min\(0\.055, actor_center_gaze/);
});

test("prop grip anchors are palm-centred for lead and cloned cast rigs", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /grip_anchor = make_pivot\("Palm grip anchor " \+ label, \(0, -0\.01, -0\.12\), wrist_pivot\)/);
  assert.match(source, /"left": shoulders\["L"\]\["gripAnchor"\]/);
  assert.match(source, /object_map\[shoulders\["L"\]\["gripAnchor"\]\]/);
  assert.match(source, /prop\.keyframe_insert\(data_path="rotation_euler", frame=end_frame\)/);
});

test("prop release physics inherits bounded animated wrist velocity", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /previous_hand_position = hand_target\.matrix_world\.translation\.copy\(\)/);
  assert.match(source, /release_hand_position = hand_target\.matrix_world\.translation\.copy\(\)/);
  assert.match(source, /velocity = sample_delta \* fps/);
  assert.match(source, /maximum_release_speed = 4\.5/);
  assert.match(source, /hand_rotation_delta = release_hand_rotation @ previous_hand_rotation\.inverted\(\)/);
  assert.match(source, /maximum_spin_speed = 6\.0/);
  assert.match(source, /release_orientation = spin_step @ release_orientation/);
  assert.match(source, /angular_velocity \*= max\(0\.05, 1\.0 - surface_friction \* 1\.45\)/);
  assert.match(source, /angular_velocity \*= max\(0\.05, 1\.0 - ground_friction \* 0\.82\)/);
  assert.match(source, /velocity\.x \*= max\(0\.05, 1\.0 - surface_friction\)/);
  assert.match(source, /ground_friction = float\(interaction\.get\("friction", 0\.22\)\)/);
  assert.match(source, /velocity\.y \*= max\(0\.05, 1\.0 - ground_friction \* 0\.55\)/);
  assert.match(source, /prop\.keyframe_insert\(data_path="rotation_euler", frame=physics_frame\)/);
  assert.doesNotMatch(source, /velocity = Vector\(\(0\.10 if interaction\.get\("hand"\)/);
});

test("two-bone arm IK supports a bounded pole vector for elbow bend direction", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  const validator = await (await import("node:fs/promises")).readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /pole_x=None, pole_z=None/);
  assert.match(source, /pole_cross = dx \* \(float\(pole_z\) - target_z\)/);
  assert.match(source, /arm_target\.get\("poleX"\), arm_target\.get\("poleZ"\)/);
  assert.match(validator, /pole vector must include bounded poleX and poleZ together/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateBlenderScene } from "./blender-render.mjs";

const base = {
  character: { name: "Mitra", palette: { body: "#d9a06c", clothing: "#4e79a7" } },
  action: "wave",
  expression: "happy"
};

test("Blender scene validation returns bounded render settings and palette", () => {
  const value = validateBlenderScene(base, { durationSeconds: 3, width: 1280, height: 720, fps: 24 });
  assert.equal(value.name, "Mitra");
  assert.equal(value.action, "wave");
  assert.equal(value.width, 1280);
  assert.equal(value.height, 720);
  assert.equal(value.colors.skin, "#d9a06c");
});

test("Blender scene validation rejects arbitrary actions, dimensions and long renders", () => {
  assert.throws(() => validateBlenderScene({ ...base, action: "execute_shell" }, { durationSeconds: 3 }), /action/);
  assert.throws(() => validateBlenderScene(base, { durationSeconds: 31 }), /duration/);
  assert.throws(() => validateBlenderScene(base, { durationSeconds: 3, width: 4096, height: 2160 }), /dimensions/);
  assert.throws(() => validateBlenderScene({ ...base, character: { name: "" } }, { durationSeconds: 3 }), /name/);
});

test("Blender scene validation accepts bounded Rhubarb viseme cues and rejects malformed cues", () => {
  const value = validateBlenderScene({ ...base, mouthCues: [{ start: 0.1, end: 0.2, shape: "C" }] }, { durationSeconds: 3 });
  assert.deepEqual(value.mouthCues, [{ start: 0.1, end: 0.2, shape: "C" }]);
  assert.throws(() => validateBlenderScene({ ...base, mouthCues: [{ start: -1, end: 0.2, shape: "C" }] }, { durationSeconds: 3 }), /mouth cue/);
  assert.throws(() => validateBlenderScene({ ...base, mouthCues: [{ start: 0, end: 0.2, shape: "invalid" }] }, { durationSeconds: 3 }), /mouth cue/);
});

test("Blender camera movement and camera framing are bounded", () => {
  const value = validateBlenderScene({ ...base, cameraMovement: "push-in", cameraSpec: { zoom: 1.2, offsetX: 120, offsetY: -50 } }, { durationSeconds: 3 });
  assert.equal(value.cameraMovement, "push-in");
  assert.deepEqual(value.cameraSpec, { zoom: 1.2, offsetX: 120, offsetY: -50 });
  assert.throws(() => validateBlenderScene({ ...base, cameraMovement: "fly-through" }, { durationSeconds: 3 }), /camera movement/);
});

test("Blender cast validation supports up to three additional independently timed actors", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [
      { id: "friend", action: "wave", expression: "happy", positionX: -2, actionCues: [{ action: "talk", startSeconds: 1, endSeconds: 2 }] },
      { id: "guide", action: "walk", expression: "thinking", positionX: 2, scale: 0.7 },
      { id: "guest", action: "sit", expression: "neutral" }
    ]
  }, { durationSeconds: 3 });
  assert.equal(value.actors.length, 3);
  assert.equal(value.actors[0].actionCues[0].action, "talk");
  assert.equal(value.actors[1].positionX, 2);
  assert.equal(value.actors[2].action, "sit");
});

test("Blender cast validation rejects duplicate IDs, invalid timing and more than four total characters", () => {
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "same" }, { id: "same" }] }, { durationSeconds: 3 }), /unique/);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", actionCues: [{ action: "run", startSeconds: 2, endSeconds: 4 }] }] }, { durationSeconds: 3 }), /outside the scene duration/);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }] }, { durationSeconds: 3 }), /up to three additional cast members/);
});

test("Blender camera paths validate bounded smooth waypoint choreography", () => {
  const cameraPathCues = [{
    startSeconds: 0.2, endSeconds: 2.8,
    waypoints: [
      { x: 6, y: -11, z: 5, targetX: 0, targetY: 0, targetZ: 2, zoom: 1 },
      { x: 4, y: -9, z: 4, targetX: 1, targetY: 0, targetZ: 2.2, zoom: 1.2 },
      { x: 7, y: -12, z: 5.5, targetX: -1, targetY: 0, targetZ: 2, zoom: 0.95 }
    ]
  }];
  const value = validateBlenderScene({ ...base, cameraPathCues }, { durationSeconds: 3 });
  assert.equal(value.cameraPathCues[0].waypoints.length, 3);
  assert.equal(value.cameraPathCues[0].waypoints[1].zoom, 1.2);
  const extendedPaths = Array.from({ length: 9 }, (_, index) => ({
    startSeconds: index * 0.3, endSeconds: index * 0.3 + 0.25, blendSeconds: 0.1,
    waypoints: [
      { x: 1, y: -5, z: 2, targetX: 0, targetY: 0, targetZ: 0 },
      { x: 2, y: -5, z: 2, targetX: 0, targetY: 0, targetZ: 0 }
    ]
  }));
  assert.equal(validateBlenderScene({ ...base, cameraPathCues: extendedPaths }, { durationSeconds: 3 }).cameraPathCues.length, 9);
  assert.throws(() => validateBlenderScene({ ...base, cameraPathCues: [{ startSeconds: 0, endSeconds: 1, waypoints: [{ x: 0, y: 0, z: 1, targetX: 0, targetY: 0, targetZ: 0 }] }] }, { durationSeconds: 3 }), /camera path cue/);
  assert.throws(() => validateBlenderScene({ ...base, cameraPathCues: [{ startSeconds: 0, endSeconds: 1, waypoints: [{ x: 30, y: 0, z: 1, targetX: 0, targetY: 0, targetZ: 0 }, { x: 0, y: 0, z: 1, targetX: 0, targetY: 0, targetZ: 0 }] }] }, { durationSeconds: 3 }), /waypoint/);
  assert.throws(() => validateBlenderScene({ ...base, cameraPathCues: [
    { startSeconds: 0, endSeconds: 2, waypoints: [{ x: 1, y: -5, z: 2, targetX: 0, targetY: 0, targetZ: 0 }, { x: 2, y: -5, z: 2, targetX: 0, targetY: 0, targetZ: 0 }] },
    { startSeconds: 1, endSeconds: 3, waypoints: [{ x: 1, y: -5, z: 2, targetX: 0, targetY: 0, targetZ: 0 }, { x: 2, y: -5, z: 2, targetX: 0, targetY: 0, targetZ: 0 }] }
  ] }, { durationSeconds: 3 }), /must not overlap/);
});

test("Blender scene script samples camera path transforms with eased waypoint interpolation", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def camera_path_sample\(cue, time_seconds\)/);
  assert.match(source, /path_pose = camera_path_sample\(camera_path, t\)/);
  assert.match(source, /camera_location = camera_location\.lerp\(path_location, path_weight\)/);
  assert.match(source, /Catmull-Rom continuity through authored waypoints/);
  assert.match(source, /2\.0\*a - 5\.0\*b \+ 4\.0\*c - d/);
});

test("Blender arm IK targets are bounded, actor-scoped and non-overlapping", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{ id: "friend" }],
    armTargets: [
      { actorId: "lead", hand: "right", startSeconds: 0.2, endSeconds: 1.2, targetX: 1.2, targetZ: 2.1 },
      { actorId: "friend", hand: "left", startSeconds: 1.2, endSeconds: 2.2, targetX: -1.1, targetZ: 2.4 }
    ]
  }, { durationSeconds: 3 });
  assert.equal(value.armTargets[0].actorId, "lead");
  assert.equal(value.armTargets[1].actorId, "friend");
  assert.throws(() => validateBlenderScene({ ...base, armTargets: [{ actorId: "missing", hand: "right", startSeconds: 0, endSeconds: 1, targetX: 0, targetZ: 2 }] }, { durationSeconds: 3 }), /actor that is not present/);
  assert.throws(() => validateBlenderScene({ ...base, armTargets: [{ actorId: "lead", hand: "right", startSeconds: 0, endSeconds: 1, targetX: 8, targetZ: 2 }] }, { durationSeconds: 3 }), /arm IK target/);
  assert.throws(() => validateBlenderScene({ ...base, armTargets: [
    { actorId: "lead", hand: "right", startSeconds: 0, endSeconds: 1.5, targetX: 1, targetZ: 2 },
    { actorId: "lead", hand: "right", startSeconds: 1, endSeconds: 2, targetX: 1, targetZ: 2 }
  ] }, { durationSeconds: 3 }), /must not overlap/);
});

test("Studio scene editor exposes camera path and arm IK authoring", async () => {
  const source = await readFile(new URL("../src/studio-page.ts", import.meta.url), "utf8");
  assert.match(source, /Advanced 3D camera path/);
  assert.match(source, /cameraPathCues/);
  assert.match(source, /Advanced arm IK/);
  assert.match(source, /armTargets:/);
  assert.match(source, /Use custom smooth camera path/);
});

test("Blender scene script solves two-bone arm targets for lead and cast rigs", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def solve_two_bone_arm\(side, target_x, target_z/);
  assert.match(source, /ik_shoulder, ik_elbow = solve_two_bone_arm/);
  assert.match(source, /arm_target\["targetX"\], arm_target\["targetZ"\]/);
});

test("Blender prop approach cues resolve against animated wrist transforms", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /Resolve approach\/reach\/touch positions against the animated wrist transforms/);
  assert.match(source, /approach = Matrix\.Translation\(Vector\(\(side \* 0\.30, 0\.0, -0\.18\)\)\) @ local_grip/);
  assert.match(source, /prop\.matrix_world = hand_target\.matrix_world @ local_grip/);
});

test("Blender cast gait counter-rotates ankles for steadier foot contact", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /actor_ankles = \{label: object_map\[legs\[label\]\["ankle"\]\]/);
  assert.match(source, /key\(actor_ankles\[label\], frame, rotation=\[-\(hip_angle \+ knee_angle \* 0\.45\)/);
  assert.match(source, /key\(actor_ankles\[label\], frame, rotation=\[math\.radians\(12 \* actor_blend\)/);
});

test("Blender fingers have independently animated proximal and distal joints", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /finger_spread = \(finger_index - 1\.5\) \* 0\.045 \* sign/);
  assert.match(source, /thumb_opposition = math\.radians\(sign \* \(18 \+ 9 \* min\(1\.0, thumb_curl\)\)\)/);
  assert.match(source, /Finger distal pivot /);
  assert.match(source, /"fingerTips": finger_tips/);
  assert.match(source, /distal_pivot = arm\["fingerTips"\]\[finger_index\]/);
  assert.match(source, /distal_pivot = actor_finger_tips\[label\]\[finger_index\]/);
});

test("Blender eyelid animation uses smooth staggered blink envelopes", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def blink_envelope\(frame, fps, offset=0\)/);
  assert.match(source, /return 1\.0 - 0\.92 \* smooth\(phase \/ 2\.0\)/);
  assert.match(source, /blink_envelope\(frame, fps, offset=\(actor_index \+ 1\)/);
});

test("Blender lead and cast rigs receive subtle head acting keyframes", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /head_pivot\.keyframe_insert\(data_path="rotation_euler", frame=frame\)/);
  assert.match(source, /actor_head_pivot\.keyframe_insert\(data_path="rotation_euler", frame=frame\)/);
  assert.match(source, /actor_nod = math\.radians\(1\.8\)/);
});

test("Blender lead gaze follows the active cast dialogue speaker", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /speaking_cast_member = next\([\s\S]*?dialogueStartSeconds[\s\S]*?dialogueDurationSeconds/);
  assert.match(source, /lead_gaze_x = max\(-0\.035, min\(0\.035, speaker_x \* 0\.018\)\)/);
});

test("Blender orbit camera uses eased angular progression", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /orbit_progress = cue_progress \* cue_progress \* \(3\.0 - 2\.0 \* cue_progress\)/);
  assert.match(source, /angle = \(orbit_progress - 0\.5\) \* 0\.62/);
});

test("Blender lead gaze target can follow the active speaker, camera or a named cast member", () => {
  const defaultValue = validateBlenderScene({ ...base, actors: [{ id: "friend", positionX: 2 }] }, { durationSeconds: 3 });
  assert.equal(defaultValue.leadGazeTarget, "speaker");
  const named = validateBlenderScene({ ...base, actors: [{ id: "friend" }], leadGazeTarget: "friend" }, { durationSeconds: 3 });
  assert.equal(named.leadGazeTarget, "friend");
  assert.equal(validateBlenderScene({ ...base, leadGazeTarget: "camera" }, { durationSeconds: 3 }).leadGazeTarget, "camera");
  assert.throws(() => validateBlenderScene({ ...base, leadGazeTarget: "missing" }, { durationSeconds: 3 }), /character present/);
  assert.throws(() => validateBlenderScene({ ...base, leadGazeTarget: "lead" }, { durationSeconds: 3 }), /Lead gaze target/);
});

test("Blender cast gaze targets resolve only to present characters", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{ id: "friend", positionX: -2, gazeTarget: "guest" }, { id: "guest", positionX: 2 }]
  }, { durationSeconds: 3 });
  assert.equal(value.actors[0].gazeTarget, "guest");
  assert.equal(value.actors[1].gazeTarget, "camera");
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", gazeTarget: "missing" }] }, { durationSeconds: 3 }), /not present/);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", gazeTarget: "friend" }] }, { durationSeconds: 3 }), /gazeTarget/);
});

test("Blender cast validation resolves independent reusable rig profiles", () => {
  const value = validateBlenderScene({
    ...base,
    rigProfile: "stylized",
    actors: [
      { id: "chibi_friend", rigProfile: "chibi" },
      { id: "hero", rigProfile: { name: "heroic", handScale: 1.22 } }
    ]
  }, { durationSeconds: 3 });
  assert.equal(value.actors[0].rigProfile.name, "chibi");
  assert.ok(value.actors[0].rigProfile.headScale > 1);
  assert.equal(value.actors[1].rigProfile.name, "heroic");
  assert.equal(value.actors[1].rigProfile.handScale, 1.22);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "bad", rigProfile: "unknown" }] }, { durationSeconds: 3 }), /Unsupported/);
});

test("Blender cast validation preserves per-speaker palette and dialogue timing", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{
      id: "speaker_b",
      action: "idle",
      dialogue: "Namaskar Mitra!",
      dialogueStartSeconds: 0.5,
      dialogueDurationSeconds: 1.2,
      palette: { body: "#e0a070", hair: "#202020", clothing: "#2288aa", accent: "#ffcc00" }
    }]
  }, { durationSeconds: 3 });
  assert.equal(value.actors[0].dialogue, "Namaskar Mitra!");
  assert.equal(value.actors[0].dialogueStartSeconds, 0.5);
  assert.equal(value.actors[0].dialogueDurationSeconds, 1.2);
  assert.equal(value.actors[0].palette.clothing, "#2288aa");
  assert.throws(() => validateBlenderScene({
    ...base,
    actors: [{ id: "speaker_b", dialogue: "Too late", dialogueStartSeconds: 2, dialogueDurationSeconds: 2 }]
  }, { durationSeconds: 3 }), /dialogue timing/);
});

test("Blender prop interactions require a valid actor reference and accept timed handoff cues", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{ id: "friend", action: "idle" }],
    propInteractions: [
      { actorId: "lead", propId: "ball", propType: "ball", state: "grip", startSeconds: 0.5, endSeconds: 1.2, hand: "right" },
      { actorId: "friend", propId: "ball", propType: "ball", state: "transfer", startSeconds: 1.2, endSeconds: 1.8, hand: "left" },
      { actorId: "friend", propId: "ball", propType: "ball", state: "release", startSeconds: 1.8, endSeconds: 2.2, hand: "left" }
    ]
  }, { durationSeconds: 3 });
  assert.equal(value.propInteractions.length, 3);
  assert.equal(value.propInteractions[1].actorId, "friend");
  assert.deepEqual(value.propInteractions[0].gripOffset, [0, 0, 0]);
  assert.deepEqual(value.propInteractions[1].gripRotation, [0, 0, 0]);
  const offsetScene = validateBlenderScene({
    ...base,
    propInteractions: [{
      actorId: "lead", propId: "book", propType: "book", state: "grip",
      startSeconds: 0, endSeconds: 1, gripOffset: [0.1, 0.02, -0.04],
      gripRotation: [0.2, 0, 1.1]
    }]
  }, { durationSeconds: 3 });
  assert.deepEqual(offsetScene.propInteractions[0].gripOffset, [0.1, 0.02, -0.04]);
  assert.deepEqual(offsetScene.propInteractions[0].gripRotation, [0.2, 0, 1.1]);
  assert.equal(value.handCues.length, 3);
  assert.deepEqual(value.handCues.map(cue => cue.pose), ["grip", "grip", "open"]);
  assert.deepEqual(value.handCues[0].fingerCurls, [0.88, 0.84, 0.80, 0.76, 0.68]);
  assert.deepEqual(value.handCues[1].fingerCurls, [0.88, 0.84, 0.80, 0.76, 0.68]);
  assert.equal(value.handCues[2].fingerCurls, undefined);
  assert.throws(() => validateBlenderScene({
    ...base,
    propInteractions: [{ actorId: "missing", propId: "ball", propType: "ball", state: "grip", startSeconds: 0, endSeconds: 1 }]
  }, { durationSeconds: 3 }), /actor that is not present/);
});

test("Blender cast action cues preserve bounded smooth blend windows", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{ id: "friend", actionCues: [{ action: "wave", startSeconds: 0.5, endSeconds: 2, blendSeconds: 0.2 }] }]
  }, { durationSeconds: 3 });
  assert.equal(value.actors[0].actionCues[0].blendSeconds, 0.2);
  assert.throws(() => validateBlenderScene({
    ...base,
    actors: [{ id: "friend", actionCues: [{ action: "wave", startSeconds: 0, endSeconds: 0.3, blendSeconds: 0.2 }] }]
  }, { durationSeconds: 3 }), /blendSeconds/);
});

test("Blender camera choreography validates shot timing and actor targets", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{ id: "friend", positionX: 2 }],
    cameraCues: [{ shot: "over-shoulder", startSeconds: 0.5, endSeconds: 2.5, blendSeconds: 0.25, targetActorId: "friend" }]
  }, { durationSeconds: 3 });
  assert.equal(value.cameraCues[0].shot, "over-shoulder");
  assert.equal(value.cameraCues[0].targetActorId, "friend");
  assert.throws(() => validateBlenderScene({
    ...base,
    cameraCues: [{ shot: "orbit", startSeconds: 0, endSeconds: 1, targetActorId: "missing" }]
  }, { durationSeconds: 3 }), /not present/);
  assert.throws(() => validateBlenderScene({
    ...base,
    cameraCues: [{ shot: "orbit", startSeconds: 0, endSeconds: 0.3, blendSeconds: 0.2 }]
  }, { durationSeconds: 3 }), /blendSeconds/);
});

test("Blender scene resolves reusable rig presets and bounded proportion overrides", () => {
  const value = validateBlenderScene({ ...base, rigProfile: "chibi" }, { durationSeconds: 3 });
  assert.equal(value.rigProfile.name, "chibi");
  assert.ok(value.rigProfile.headScale > 1);
  const custom = validateBlenderScene({ ...base, rigProfile: { name: "heroic", handScale: 1.2 } }, { durationSeconds: 3 });
  assert.equal(custom.rigProfile.handScale, 1.2);
  assert.throws(() => validateBlenderScene({ ...base, rigProfile: "unknown" }, { durationSeconds: 3 }), /Unsupported/);
});

test("Blender hand cues validate actor, hand, pose, timing and five finger curls", () => {
  const value = validateBlenderScene({
    ...base,
    actors: [{ id: "friend" }],
    handCues: [
      { actorId: "lead", hand: "right", pose: "pinch", startSeconds: 0.5, endSeconds: 2, fingerCurls: [0.6, 0.1, 0.1, 0.1, 0.5], fingerSpread: 0.35 },
      { actorId: "friend", hand: "left", pose: "fist", startSeconds: 1, endSeconds: 2 }
    ]
  }, { durationSeconds: 3 });
  assert.equal(value.handCues.length, 2);
  assert.equal(value.handCues[0].fingerCurls[0], 0.6);
  assert.equal(value.handCues[0].fingerSpread, 0.35);
  assert.equal(value.handCues[1].fingerSpread, 1);
  assert.throws(() => validateBlenderScene({
    ...base,
    handCues: [{ actorId: "missing", hand: "right", pose: "fist", startSeconds: 0, endSeconds: 1 }]
  }, { durationSeconds: 3 }), /actor that is not present/);
  assert.throws(() => validateBlenderScene({
    ...base,
    handCues: [{ actorId: "lead", hand: "right", pose: "fist", startSeconds: 0, endSeconds: 1, fingerCurls: [0, 0, 0, 0] }]
  }, { durationSeconds: 3 }), /five values/);
  assert.throws(() => validateBlenderScene({
    ...base,
    handCues: [{ actorId: "lead", hand: "right", pose: "fist", startSeconds: 0, endSeconds: 1, fingerSpread: 1.1 }]
  }, { durationSeconds: 3 }), /fingerSpread must be between 0 and 1/);
});

test("Blender lead and cast rigs validate timed facial expression transitions", () => {
  const value = validateBlenderScene({
    ...base,
    expressionCues: [{ expression: "surprised", startSeconds: 0.5, endSeconds: 2, blendSeconds: 0.2 }],
    actors: [{ id: "friend", expression: "neutral", expressionCues: [{ expression: "happy", startSeconds: 1, endSeconds: 2 }] }]
  }, { durationSeconds: 3 });
  assert.equal(value.expressionCues[0].expression, "surprised");
  assert.equal(value.actors[0].expressionCues[0].expression, "happy");
  assert.throws(() => validateBlenderScene({
    ...base,
    expressionCues: [{ expression: "happy", startSeconds: 0, endSeconds: 0.3, blendSeconds: 0.2 }]
  }, { durationSeconds: 3 }), /blendSeconds/);
});

test("Blender scene accepts expanded cinematic lighting presets and rejects unknown values", () => {
  const value = validateBlenderScene({ ...base, lookPreset: "golden-hour" }, { durationSeconds: 3 });
  assert.equal(value.lookPreset, "golden-hour");
  assert.throws(() => validateBlenderScene({ ...base, lookPreset: "laser-show" }, { durationSeconds: 3 }), /lighting preset/);
});

test("Blender scenes block external assets without explicit commercial and derivative rights", () => {
  const asset = { assetId: "tree-texture", assetType: "texture", license: "CC-BY-4.0", sourceUrl: "https://assets.example/tree.png", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", verifiedAt: "2026-12-29T00:00:00.000Z", sha256: "a".repeat(64), commercialUse: true, derivativeWorks: true, creator: "Example creator", attribution: "Credit Example creator" };
  const value = validateBlenderScene({ ...base, assetProvenance: [asset] }, { durationSeconds: 3 });
  assert.equal(value.assetRights.assetCount, 1);
  assert.throws(() => validateBlenderScene({ ...base, assetProvenance: [{ ...asset, commercialUse: false }] }, { durationSeconds: 3 }), /commercial and derivative-use rights/);
  assert.throws(() => validateBlenderScene({ ...base, assetProvenance: [{ ...asset, license: "unknown", commercialUse: false }] }, { durationSeconds: 3 }), /commercial and derivative-use rights/);
});

test("Blender scene validates supported particle effect presets", () => {
  const value = validateBlenderScene({ ...base, particleEffect: "sparkles" }, { durationSeconds: 3 });
  assert.equal(value.particleEffect, "sparkles");
  assert.throws(() => validateBlenderScene({ ...base, particleEffect: "fireworks" }, { durationSeconds: 3 }), /particle effect/);
});

test("Blender camera cues normalize a custom lead ID without temporal-reference errors", () => {
  const value = validateBlenderScene({
    ...base,
    character: { ...base.character, id: "hero_main" },
    cameraCues: [{ shot: "close-up", startSeconds: 0.5, endSeconds: 2, targetActorId: "hero_main" }]
  }, { durationSeconds: 3 });
  assert.equal(value.cameraCues[0].targetActorId, "lead");
});

test("Blender scene preserves every supported cinematic lighting preset", () => {
  for (const lookPreset of ["cinematic", "warm", "night", "magic", "studio", "dramatic", "softbox", "golden-hour"]) {
    assert.equal(validateBlenderScene({ ...base, lookPreset }, { durationSeconds: 3 }).lookPreset, lookPreset);
  }
});


test("Blender camera choreography rejects overlapping shot cues", () => {
  assert.throws(() => validateBlenderScene({
    ...base,
    cameraCues: [
      { shot: "wide", startSeconds: 0, endSeconds: 1.5 },
      { shot: "close-up", startSeconds: 1.25, endSeconds: 2.5 }
    ]
  }, { durationSeconds: 3 }), /must not overlap/);
});


test("Blender cast validation rejects unsupported actions and expressions instead of silently changing them", () => {
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", action: "teleport" }] }, { durationSeconds: 3 }), /cast member action/);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", expression: "ecstatic" }] }, { durationSeconds: 3 }), /cast member expression/);
});


test("Blender scene validation rejects malformed or oversized cue collections instead of truncating them", () => {
  assert.throws(() => validateBlenderScene({ ...base, cameraCues: {} }, { durationSeconds: 3 }), /camera cues must be an array/);
  assert.throws(() => validateBlenderScene({ ...base, cameraCues: Array.from({ length: 33 }, () => ({ shot: "wide", startSeconds: 0, endSeconds: 0.1 })) }, { durationSeconds: 3 }), /at most 32/);
  assert.throws(() => validateBlenderScene({ ...base, actors: {} }, { durationSeconds: 3 }), /array of up to three/);
  assert.throws(() => validateBlenderScene({ ...base, handCues: Array.from({ length: 65 }, () => ({ actorId: "lead", hand: "left", pose: "open", startSeconds: 0, endSeconds: 1 })) }, { durationSeconds: 3 }), /at most 64/);
});


test("Blender cast validation rejects malformed and oversized nested cue arrays", () => {
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", actionCues: {} }] }, { durationSeconds: 3 }), /action cues must be an array/);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "friend", expressionCues: Array.from({ length: 65 }, () => ({ expression: "happy", startSeconds: 0, endSeconds: 1 })) }] }, { durationSeconds: 3 }), /expression cues must be an array/);
});


test("Blender cast rig scaling is relative to the lead profile and scales limb geometry", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def profile_ratio\(key\):[\s\S]*?return actor_value \/ max\(0\.001, lead_value\)/);
  assert.match(source, /clone\.scale\.z \*= profile_ratio\("armLength"\)/);
  assert.match(source, /clone\.scale\.z \*= profile_ratio\("legLength"\)/);
  assert.match(source, /scale_object\(clone, profile_ratio\("headScale"\)\)/);
});


test("Blender cast validation rejects overlapping action, expression and viseme cues", () => {
  assert.throws(() => validateBlenderScene({
    ...base,
    actors: [{ id: "friend", actionCues: [
      { action: "wave", startSeconds: 0, endSeconds: 1 },
      { action: "talk", startSeconds: 0.8, endSeconds: 2 }
    ] }]
  }, { durationSeconds: 3 }), /action cues must not overlap/);
  assert.throws(() => validateBlenderScene({
    ...base,
    actors: [{ id: "friend", expressionCues: [
      { expression: "happy", startSeconds: 0, endSeconds: 1 },
      { expression: "thinking", startSeconds: 0.8, endSeconds: 2 }
    ] }]
  }, { durationSeconds: 3 }), /expression cues must not overlap/);
  assert.throws(() => validateBlenderScene({
    ...base,
    actors: [{ id: "friend", mouthCues: [
      { start: 0, end: 1, shape: "A" },
      { start: 0.8, end: 1.2, shape: "B" }
    ] }]
  }, { durationSeconds: 3 }), /mouth cues must not overlap/);
});


test("camera path sampler preserves continuous Catmull-Rom waypoint velocity", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  const sampler = source.slice(source.indexOf("def camera_path_sample"), source.indexOf("# Animate character root"));
  assert.match(sampler, /Catmull-Rom continuity/);
  assert.match(sampler, /local = scaled - index/);
  assert.doesNotMatch(sampler, /local = local \* local \* \(3\.0 - 2\.0 \* local\)/);
  assert.match(sampler, /2\.0\*a - 5\.0\*b \+ 4\.0\*c - d/);
});


test("Blender scene implements analytic two-bone leg IK for lead and cast", async () => {
 const source=await readFile(new URL("./blender_scene.py",import.meta.url),"utf8");
 assert.match(source,/def solve_two_bone_leg\(/);
 assert.match(source,/cfg\.get\("legTargets", \[\]\)/);
 assert.match(source,/item\["actorId"\] == actor_cfg\["id"\].*cfg\.get\("legTargets"/);
});


test("Blender facial acting layers expression eyelid tension over blink envelopes", async () => {
 const source=await readFile(new URL("./blender_scene.py",import.meta.url),"utf8");
 assert.match(source,/eye_tension_profiles = \{"happy": 0\.91/);
 assert.match(source,/actor_eye_tension_profiles = \{"happy": 0\.91/);
 assert.match(source,/blink \* eye_tension/);
});


test("Blender renderer server forwards leg IK cues from scene manifests", async () => {
 const source=await readFile(new URL("./server.mjs",import.meta.url),"utf8");
 assert.match(source,/legTargets: track\.legTargets/);
});


test("Blender eyelid micro-expression tension blends between base and target expressions", async () => {
 const source=await readFile(new URL("./blender_scene.py",import.meta.url),"utf8");
 assert.match(source,/base_eye_tension \+ \(target_eye_tension - base_eye_tension\) \* expression_weight/);
 assert.match(source,/actor_base_eye_tension \+ \(actor_target_eye_tension - actor_base_eye_tension\) \* actor_expression_weight/);
});


test("Blender scene validation preserves supported motion transition curves", () => {
  const scene = validateBlenderScene({ ...base, motionCues: [{ action: "walk", startSeconds: 0, endSeconds: 2, blendCurve: "smootherstep" }] }, { durationSeconds: 3, width: 1280, height: 720, fps: 24 });
  assert.equal(scene.motionCues[0].blendCurve, "smootherstep");
  assert.throws(() => validateBlenderScene({ ...base, motionCues: [{ action: "walk", startSeconds: 0, endSeconds: 2, blendCurve: "spring" }] }, { durationSeconds: 3, width: 1280, height: 720, fps: 24 }), /blendCurve/);
});


test("Blender scene includes procedural material maps, AO, HDRI, atmosphere and cinematic render effects", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /ShaderNodeNormalMap/);
  assert.match(source, /roughness variation/);
  assert.match(source, /ShaderNodeAmbientOcclusion/);
  assert.match(source, /ShaderNodeTexEnvironment/);
  assert.match(source, /use_shadow = True/);
  assert.match(source, /Procedural terrain deformation/);
  assert.match(source, /Cinematic volumetric atmosphere/);
  assert.match(source, /use_motion_blur/);
  assert.match(source, /scene.view_settings.view_transform = "AgX"/);
});

test("Blender particle and suspension effects use deterministic frame simulation", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /Deterministic ballistic particle simulation/);
  assert.match(source, /Suspension test vehicle chassis/);
  assert.match(source, /spring-damper response/);
  assert.match(source, /for collision_pass in range\(8\)/);
  assert.match(source, /early exit once no overlap remains/);
  assert.match(source, /suspension.get\("stiffness"/);
  assert.match(source, /suspension_substeps = 4/);
  assert.match(source, /Hard-stop contacts remove only outward velocity/);
});


test("Blender normalized scene preserves bounded render FX settings", () => {
  const scene = validateBlenderScene({
    ...base,
    renderFx: {
      motionBlur: true,
      motionBlurShutter: 0.4,
      volumetricDensity: 0.025,
      terrain: { enabled: true, strength: 0.3, scale: 2.8 },
      suspension: { enabled: true, stiffness: 32, damping: 7.2, wheelBase: 2.4, trackWidth: 1.4, travel: 0.2 },
      colorGrade: { exposure: 0.4, gamma: 1.02 }
    }
  }, { durationSeconds: 3, width: 1280, height: 720, fps: 24 });
  assert.equal(scene.renderFx.motionBlur, true);
  assert.equal(scene.renderFx.volumetricDensity, 0.025);
  assert.equal(scene.renderFx.terrain.enabled, true);
  assert.equal(scene.renderFx.suspension.enabled, true);
  assert.equal(scene.renderFx.colorGrade.exposure, 0.4);
});


test("Blender render server forwards scene render FX settings", async () => {
  const source = await readFile(new URL("./server.mjs", import.meta.url), "utf8");
  assert.match(source, /renderFx: track\.renderFx/);
});


test('Blender scene supports HDRI, shadow softness and per-corner suspension', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /BLENDER_HDRI_PATH/);
  assert.match(source, /softShadowScale/);
  assert.match(source, /AgX - Medium High Contrast/);
  assert.match(source, /corner_states/);
  assert.match(source, /corner_offsets/);
});


test('Blender material and particle systems consume bounded AO and particle settings', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /ao_settings = cfg\.get\("renderFx"/);
  assert.match(source, /ao_settings\.get\("distance"/);
  assert.match(source, /particle_settings = render_fx\.get\("particles"/);
  assert.match(source, /particle_settings\.get\("count"/);
  assert.match(source, /particle_settings\.get\("speed"/);
  assert.match(source, /particle_settings\.get\("wind"/);
});


test('Blender renderer configures bounded Cycles quality and adaptive sampling', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /render_quality\.get\("samples"/);
  assert.match(source, /use_adaptive_sampling/);
  assert.match(source, /adaptive_threshold/);
  assert.match(source, /render_quality\.get\("denoise"/);
});


test('Blender procedural material graph applies configurable normal and roughness detail', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /materialDetail/);
  assert.match(source, /normalStrength/);
  assert.match(source, /roughnessVariation/);
  assert.match(source, /ShaderNodeNormalMap/);
  assert.match(source, /ShaderNodeTexNoise/);
});


test('Blender particle integration applies exponential drag and ground bounce', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /particle_drag =/);
  assert.match(source, /particle_restitution =/);
  assert.match(source, /math\.exp\(-particle_drag \* dt\)/);
  assert.match(source, /velocity_z = -velocity_z \* particle_restitution/);
});


test('Blender volume shader applies bounded anisotropy and emission', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /volumetricAnisotropy/);
  assert.match(source, /principled\.inputs\["Anisotropy"\]/);
  assert.match(source, /volumetricEmission/);
  assert.match(source, /Emission Strength/);
});


test("Blender volume shader applies bounded anisotropy and emission", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /volumetricAnisotropy/);
  assert.match(source, /principled\.inputs\["Anisotropy"\]/);
  assert.match(source, /volumetricEmission/);
  assert.match(source, /Emission Strength/);
});


test("cast character arm IK forwards optional elbow pole vectors", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /actor_rig\.get\("armLength", 1\.0\)\), arm_target\.get\("poleX"\), arm_target\.get\("poleZ"\)/);
});


test("suspension rig spins wheels on their axle and steers the front axle", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /wheel\.rotation_euler\[1\] = time_value \* 3\.5/);
  assert.match(source, /if axle == 1 else 0\\.0/);
});


test('Blender materials load optional tangent-space normal and bitmap roughness maps as Non-Color data', async () => {
  const source = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  assert.match(source, /normalMapPath/);
  assert.match(source, /tangent-space normal texture/);
  assert.match(source, /image\.colorspace_settings\.name = "Non-Color"/);
  assert.match(source, /roughnessMapPath/);
  assert.match(source, /bitmap roughness texture/);
  assert.match(source, /image\.colorspace_settings\.name = "Non-Color"/);
});

test("Blender texture maps report missing or corrupt local assets and retain procedural fallback", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def load_non_color_image\(texture_path, label\):/);
  assert.match(source, /os\.path\.realpath\(texture_path\)/);
  assert.match(source, /using procedural fallback/);
  assert.match(source, /unable to load .* map/);
  assert.match(source, /image\.colorspace_settings\.name = "Non-Color"/);
});

test("Blender HDRI failures fall back to procedural world lighting", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /hdri_width < 16/);
  assert.match(source, /using procedural world background/);
  assert.match(source, /unable to load HDRI/);
});

test("Blender adapter expects at least two frames like the scene script", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /Math\.max\(2, Math\.ceil\(config\.durationSeconds \* config\.fps\)\)/);
});

test("Blender adapter validates every output frame and rejects empty frames", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /for \(let frameIndex = 0; frameIndex < expectedFrames; frameIndex \+= 1\)/);
  assert.match(source, /Blender did not produce expected frame/);
  assert.match(source, /frameStat\.size < 128/);
});

test("Bitmap normal maps feed the bump normal input so they survive final BSDF wiring", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /links\.new\(tangent_normal\.outputs\["Normal"\], bump\.inputs\["Normal"\]\)/);
  assert.match(source, /links\.new\(bump\.outputs\["Normal"\], bsdf\.inputs\["Normal"\]\)/);
  assert.doesNotMatch(source, /links\.new\(tangent_normal\.outputs\["Normal"\], bsdf\.inputs\["Normal"\]\)/);
});

test("Cycles renderer uses bounded CPU path-tracing quality and compatible denoising", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /scene\.cycles\.denoiser = "OPENIMAGEDENOISE"/);
  assert.match(source, /\("max_bounces", 8\)/);
  assert.match(source, /\("diffuse_bounces", 3\)/);
  assert.match(source, /\("glossy_bounces", 4\)/);
  assert.match(source, /scene\.cycles\.use_light_tree = True/);
});

test("Blender adapter validates PNG headers and exact output dimensions", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /pngSignature = \[137, 80, 78, 71, 13, 10, 26, 10\]/);
  assert.match(source, /header\.toString\("ascii", 12, 16\) !== "IHDR"/);
  assert.match(source, /header\.readUInt32BE\(16\)/);
  assert.match(source, /frameWidth !== config\.width \|\| frameHeight !== config\.height/);
  assert.match(source, /await frameHandle\.close\(\)/);
});

test("Blender image assets are restricted to configured mounted roots", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def is_allowed_asset_path\(candidate_path, max_bytes=/);
  assert.match(source, /os\.path\.commonpath\(\(resolved, root_path\)\) == root_path/);
  assert.match(source, /BLENDER_ASSET_ROOTS/);
  assert.match(source, /is_allowed_asset_path\(resolved_hdri_path, max_bytes=/);
  assert.match(source, /is_allowed_asset_path\(resolved_path\)/);
});

test("Blender render retries clear stale numbered PNG frames before starting", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /const existingFrames = await readdir\(outputDir\)/);
  assert.match(source, /\^frame-\\d\{4\}\\.png\$/);
  assert.match(source, /map\(name => unlink\(path\.join\(outputDir, name\)\)\)/);
});

test("Cycles denoising enables albedo and normal guidance when supported", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /denoising_input_passes/);
  assert.match(source, /RGB_ALBEDO_NORMAL/);
});

test("HDRI environment supports bounded world-space rotation mapping", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /hdri_mapping\.inputs\["Rotation"\]\.default_value\[2\] = math\.radians/);
  assert.match(source, /texture_coordinates\.outputs\["Generated"\], hdri_mapping\.inputs\["Vector"\]/);
  assert.match(source, /hdri_mapping\.outputs\["Vector"\], environment\.inputs\["Vector"\]/);
});

test("MCP render schema accepts bounded HDRI rotation in degrees", async () => {
  const source = await readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  assert.match(source, /hdriRotation:z\.number\(\)\.min\(-360\)\.max\(360\)\.optional\(\)/);
});

test("HDRI image datablocks keep scene-linear color separate from Non-Color maps", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /environment_image = bpy\.data\.images\.load\(resolved_hdri_path, check_existing=False\)/);
  assert.match(source, /image\.colorspace_settings\.name = "Non-Color"/);
});

test("Blender adapter forwards every Studio render FX group into scene configuration", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  for (const field of ["useHdri:", "hdriStrength:", "hdriRotation:", "softShadowScale:", "materialDetail:", "renderQuality:", "ambientOcclusion:", "particles:", "volumetricAnisotropy:", "volumetricEmission:", "colorGrade:"]) {
    assert.ok(source.includes(field), "missing Blender renderFx forwarding field " + field);
  }
  assert.match(source, /normalMapPath: localPath\(detail\.normalMapPath\)/);
  assert.match(source, /roughnessMapPath: localPath\(detail\.roughnessMapPath\)/);
});

test("Blender scene config preserves bounded Studio material, quality, lighting and simulation settings", async () => {
  const { validateBlenderScene } = await import("./blender-render.mjs");
  const value = validateBlenderScene({
    ...base,
    renderFx: {
      useHdri: false, hdriStrength: 4, hdriRotation: 180, softShadowScale: 1.5,
      materialDetail: { scale: 1.4, normalStrength: 0.8, roughnessVariation: 0.3, normalMapPath: "/data/normal.png", normalMapStrength: 1.2, roughnessMapPath: "/data/rough.png" },
      renderQuality: { samples: 64, denoise: true, adaptiveSampling: false, noiseThreshold: 0.01 },
      ambientOcclusion: { strength: 0.3, distance: 0.6 },
      particles: { count: 48, speed: 1.5, wind: 0.4, drag: 1.2, restitution: 0.5 },
      volumetricDensity: 0.02, volumetricAnisotropy: 0.4, volumetricEmission: 0.2,
      colorGrade: { look: "AgX - Medium High Contrast", exposure: 0.5, gamma: 1.05 }
    }
  }, { durationSeconds: 3 });
  assert.equal(value.renderFx.useHdri, false);
  assert.equal(value.renderFx.hdriRotation, 180);
  assert.equal(value.renderFx.materialDetail.normalMapPath, "/data/normal.png");
  assert.equal(value.renderFx.materialDetail.roughnessMapPath, "/data/rough.png");
  assert.equal(value.renderFx.renderQuality.samples, 64);
  assert.equal(value.renderFx.ambientOcclusion.distance, 0.6);
  assert.equal(value.renderFx.particles.count, 48);
  assert.equal(value.renderFx.volumetricAnisotropy, 0.4);
  assert.equal(value.renderFx.colorGrade.gamma, 1.05);
});

test("Blender adapter prefers a scene HDRI path and falls back to the mounted environment path", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /hdriPath: fx\.useHdri === false \? undefined : \(localPath\(fx\.hdriPath\) \?\? localPath\(process\.env\.BLENDER_HDRI_PATH\)\)/);
  const schema = await readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  assert.match(schema, /hdriPath:z\.string\(\)\.max\(1024\)\.optional\(\)/);
});

test("Blender scene config preserves the selected mounted HDRI image path", async () => {
  const value = validateBlenderScene({ ...base, renderFx: { useHdri: true, hdriPath: "/data/assets/studio-sky.exr" } }, { durationSeconds: 3 });
  assert.equal(value.renderFx.hdriPath, "/data/assets/studio-sky.exr");
});

test("Cycles sampling seed is deterministic across animation frames", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /scene\.cycles\.seed = max\(0, min\(2147483647, int\(cfg\.get\("seed", 17\)\)\)\)/);
  assert.match(source, /scene\.cycles\.use_animated_seed = False/);
});

test("generated Blender meshes without UV layers receive a smart UV unwrap", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /def ensure_generated_mesh_uvs\(\):/);
  assert.match(source, /len\(obj\.data\.uv_layers\) == 0/);
  assert.match(source, /bpy\.ops\.uv\.smart_project\(island_margin=0\.025/);
  assert.match(source, /ensure_generated_mesh_uvs\(\)/);
});

test("Blender animation rendering uses stable sampling and persistent scene data", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.doesNotMatch(source, /scene\.cycles\.seed = 0/);
  assert.match(source, /scene\.cycles\.use_animated_seed = False/);
  assert.match(source, /scene\.render\.use_persistent_data = True/);
  assert.match(source, /scene\.render\.image_settings\.compression = 15/);
});

test("Generated Blender meshes receive UV unwraps independently with per-object warnings", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /for obj in mesh_objects:/);
  assert.match(source, /bpy\.context\.view_layer\.objects\.active = obj/);
  assert.match(source, /automatic smart unwrap failed for /);
  assert.match(source, /smart unwrap did not create UVs for /);
});

test("Blender image asset loader enforces supported formats and bounded file sizes", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /\.png.*\.jpg.*\.jpeg.*\.webp.*\.tif.*\.tiff.*\.exr.*\.hdr.*\.bmp/);
  assert.match(source, /max_bytes=64 \* 1024 \* 1024/);
  assert.match(source, /max_bytes=128 \* 1024 \* 1024/);
  assert.match(source, /0 < file_size <= max_bytes/);
});

test("Blender Python exceptions cause a non-zero renderer process exit", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /"--python-exit-code", "1", "--python", scriptPath/);
});

test("Blender render worker disables startup auto-execution", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /"--factory-startup", "--disable-autoexec"/);
});

test("Blender adapter rejects a scene script path that is not a regular file", async () => {
  const source = await readFile(new URL("./blender-render.mjs", import.meta.url), "utf8");
  assert.match(source, /const scriptStat = await stat\(scriptPath\)\.catch\(\(\) => null\)/);
  assert.match(source, /!scriptStat\.isFile\(\)/);
});

test("Blender scene script requires a compatible AgX-capable runtime", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /bpy\.app\.version < \(3, 0, 0\)/);
  assert.match(source, /Blender 3\.0 or newer is required/);
});

test("Blender renderer image build rejects runtimes older than 3.0", async () => {
  const dockerfile = await readFile(new URL("./Dockerfile", import.meta.url), "utf8");
  assert.match(dockerfile, /assert bpy\.app\.version >= \(3, 0, 0\)/);
});

test("Blender color management selects AgX when available and falls back to Filmic", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /if "AgX" in valid_transforms:/);
  assert.match(source, /elif "Filmic" in valid_transforms:/);
  assert.match(source, /scene\.view_settings\.view_transform = "Standard"/);
  assert.match(source, /elif "Medium High Contrast" in valid_looks:/);
});

test("Blender renderer image build verifies that the Cycles engine is installed", async () => {
  const dockerfile = await readFile(new URL("./Dockerfile", import.meta.url), "utf8");
  assert.match(dockerfile, /Cycles render engine required/);
  assert.match(dockerfile, /RenderSettings\.bl_rna\.properties\['engine'\]\.enum_items/);
});

test("Blender warns when HDRI is enabled without a mounted image path", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /HDRI is enabled but no mounted HDRI path was supplied/);
});

test("Blender UV unwrap falls back when older operator builds omit area_weight", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /except TypeError:\s+# Older supported Blender builds omit the area_weight option\.\s+bpy\.ops\.uv\.smart_project\(island_margin=0\.025, correct_aspect=True\)/);
});

test("Blender UV preparation activates an existing UV layer when none is active", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /obj\.data\.uv_layers\.active is None/);
  assert.match(source, /obj\.data\.uv_layers\.active = obj\.data\.uv_layers\[0\]/);
});


test("Blender local texture maps enforce decoded image dimension and pixel limits", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /width > 16384/);
  assert.match(source, /width \* height > 67108864/);
  assert.match(source, /decoded texture dimensions exceed the 16K \/ 64-megapixel safety limit/);
});

test("Blender HDRI images enforce decoded image dimension and pixel limits", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /hdri_width > 32768/);
  assert.match(source, /hdri_width \* hdri_height > 134217728/);
  assert.match(source, /HDRI decoded dimensions exceed the 32K \/ 128-megapixel safety limit/);
});

test("MCP scene patch schema retains elbow pole controls without duplicate object keys", async () => {
  const source = await readFile(new URL("../src/youtube-video-renderer-tools.ts", import.meta.url), "utf8");
  for (const field of ["cameraPathCues:z.array", "armTargets:z.array", "legTargets:z.array", "leadGazeTarget:z.string"]) {
    assert.equal(source.split(field).length - 1, ["cameraPathCues:z.array", "armTargets:z.array", "legTargets:z.array"].includes(field) ? 2 : 1, "expected the known scene + patch schema field count for " + field);
  }
  assert.match(source, /poleX:z\.number\(\)\.min\(-5\)\.max\(5\)\.optional\(\)/);
  assert.match(source, /poleZ:z\.number\(\)\.min\(0\)\.max\(6\)\.optional\(\)/);
});

test("Blender scene validation bounds arm and leg IK cue collections", () => {
  const validArm = { actorId: "lead", hand: "left", startSeconds: 0, endSeconds: 1, targetX: -1, targetZ: 2 };
  const validLeg = { actorId: "lead", leg: "left", startSeconds: 0, endSeconds: 1, targetY: -0.2, targetZ: 0.5 };
  assert.throws(() => validateBlenderScene({ ...base, armTargets: "invalid" }, { durationSeconds: 3 }), /arm IK targets must be an array/);
  assert.throws(() => validateBlenderScene({ ...base, legTargets: "invalid" }, { durationSeconds: 3 }), /leg IK targets must be an array/);
  assert.throws(() => validateBlenderScene({ ...base, armTargets: Array(65).fill(validArm) }, { durationSeconds: 3 }), /arm IK targets must be an array of at most 64/);
  assert.throws(() => validateBlenderScene({ ...base, legTargets: Array(65).fill(validLeg) }, { durationSeconds: 3 }), /leg IK targets must be an array of at most 64/);
});

test("Blender leg IK targets must reference an actor in the scene", () => {
  const target = { actorId: "missing-actor", leg: "left", startSeconds: 0, endSeconds: 1, targetY: 0, targetZ: 0.5 };
  assert.throws(() => validateBlenderScene({ ...base, legTargets: [target] }, { durationSeconds: 3 }), /Leg IK target references a character/);
});

test("Blender render blocks external assets with stale rights verification", () => {
  const asset = {
    assetId: "old-texture",
    assetType: "texture",
    license: "CC0-1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl: "https://assets.example.org/texture.png",
    sha256: "a".repeat(64),
    commercialUse: true,
    derivativeWorks: true,
    verifiedAt: "2020-01-01T00:00:00.000Z"
  };
  assert.throws(() => validateBlenderScene({ ...base, assetProvenance: [asset] }, { durationSeconds: 3 }), /current, verified commercial and derivative-use rights/);
});

test("rejected bitmap texture datablocks are cleaned up when unreferenced", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /image = None\s+try:\s+image = bpy\.data\.images\.load\(resolved_path, check_existing=True\)/);
  assert.match(source, /if image is not None and image\.users == 0:\s+bpy\.data\.images\.remove\(image\)/);
});

test("Blender IK overlap validation catches nested intervals separated by other actors", () => {
  const arm = (actorId, startSeconds, endSeconds) => ({ actorId, hand: "left", startSeconds, endSeconds, blendSeconds: 0.1, targetX: -1, targetZ: 2 });
  const leg = (actorId, startSeconds, endSeconds) => ({ actorId, leg: "left", startSeconds, endSeconds, blendSeconds: 0.1, targetY: 0, targetZ: 0.5 });
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "other", name: "Other" }], armTargets: [arm("lead", 0, 2.5), arm("other", 0.5, 0.8), arm("lead", 1, 1.5)] }, { durationSeconds: 3 }), /arm IK targets for the same hand must not overlap/);
  assert.throws(() => validateBlenderScene({ ...base, actors: [{ id: "other", name: "Other" }], legTargets: [leg("lead", 0, 2.5), leg("other", 0.5, 0.8), leg("lead", 1, 1.5)] }, { durationSeconds: 3 }), /leg IK targets for the same leg must not overlap/);
});


test('Blender terrain supports bounded multi-octave ridged relief', async () => {
  const sceneSource = await readFile(new URL('./blender_scene.py', import.meta.url), 'utf8');
  const adapterSource = await readFile(new URL('./blender-render.mjs', import.meta.url), 'utf8');
  const schemaSource = await readFile(new URL('../src/youtube-video-renderer-tools.ts', import.meta.url), 'utf8');
  assert.match(sceneSource, /terrain_texture\.noise_depth = max\(0, min\(6/);
  assert.match(sceneSource, /terrain_texture\.noise_type = "HARD" if terrain\.get\("ridged", True\)/);
  assert.match(sceneSource, /x_subdivisions=96 if terrain\.get\("enabled"\)/);
  assert.match(adapterSource, /detail: Number\.isInteger\(terrain\.detail\)/);
  assert.match(adapterSource, /ridged: terrain\.ridged !== false/);
  assert.match(schemaSource, /detail:z\.number\(\)\.int\(\)\.min\(0\)\.max\(6\)/);
  assert.match(schemaSource, /ridged:z\.boolean\(\)\.optional\(\)/);
});


test("cast rig hip pivots use the dedicated hip-width profile instead of shoulder width", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /object_name\.startswith\("Hip pivot "\):\s*scale_axis\(clone, 0, profile_ratio\("hipWidth"\)\)/);
});

test("cast hand profile scales palm grip anchors with the articulated hand", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.match(source, /object_name\.startswith\(\("Palm ", "Palm grip anchor ", "Finger base ", "Finger distal pivot ", "Thumb base "\)\)/);
  assert.match(source, /scale_object\(clone, profile_ratio\("handScale"\)\)/);
});

test("lead and cast rigs apply bounded per-cue finger spread", async () => {
  const source = await readFile(new URL("./blender_scene.py", import.meta.url), "utf8");
  assert.equal((source.match(/hand_cue\.get\("fingerSpread", 1\.0\)/g) || []).length, 2);
  assert.match(source, /finger_spread = \(finger_index - 1\.5\) \* 0\.045 \* sign \* \(float\(hand_cue\.get\("fingerSpread", 1\.0\)\) if hand_cue else 1\.0\)/);
});

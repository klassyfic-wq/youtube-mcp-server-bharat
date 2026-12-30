# Cinematic 3D production roadmap

## Current baseline (verified in source)

Klassyfic currently has a procedural SVG character renderer, a multi-character scene path, saved character specs, local speech adapters, Rhubarb Lip Sync cues, FFmpeg audio/video finishing, and optional HyperFrames composition. These are valuable foundations, but the procedural character path is still 2D vector animation. The renderer image does not currently install Blender, and there is no Blender render adapter in the Cloud Run job. Therefore current output must not be described as full 3D character animation.

## Target pipeline

    Brief + rights
      -> script/dialogue + sound-first beat sheet
      -> character bible + reference sheets + asset provenance
      -> storyboard + animatic + camera plan
      -> Blender scene / reusable rig / environment
      -> golden poses + hand/contact review
      -> body acting + facial acting + visemes + secondary motion
      -> lighting + materials + particles / physics where justified
      -> Blender frames / shot renders
      -> FFmpeg mix + subtitles + encode + ffprobe
      -> visual + temporal + audio QA
      -> private preview + approval

## Tool choices and boundaries

| Area | Preferred tool | Responsibility |
|---|---|---|
| Full 3D scene, rigging, animation, camera, lighting, rendering | Blender | Real 3D characters and environments |
| Animation direction and QA method | MIT-licensed Blender Procedural Animation Skill | Golden poses, 12 principles, hands, contacts, independent review, render gates |
| Phoneme/viseme timing | Existing Rhubarb Lip Sync adapter | Generate mouth cue timing; map to each character's face controls |
| Motion graphics / titles / hybrid overlays | HyperFrames + GSAP / Three.js | Deterministic typography, 2.5D/3D graphic scenes and transitions |
| Edit, audio, subtitles, encode, probe | FFmpeg + ffprobe | Speaker mix, music ducking, SFX, loudness, subtitles and file verification |
| Story checkpoints | Existing render manifest + OpenMontage-inspired workflow | Resume completed stages; do not import AGPL-3.0 application source |

External references:
- Blender: https://www.blender.org/
- Blender procedural animation skill (MIT for code/skills only): https://github.com/remi-kailli/blender-procedural-animation-skill
- Blender lip-sync addon (GPL-3.0; evaluate before use, not vendored): https://github.com/Charley3d/lip-sync
- Agent-automatable Blender scene pipeline (MIT; architecture reference only): https://github.com/DvaitAI-tech/anim-studio
- FFmpeg: https://ffmpeg.org/
- FFmpeg Skill (MIT; agent-side workflow): https://github.com/kajisho5/ffmpeg-skill

The Blender procedural skill explicitly excludes its example films, characters, brand assets, reference images and voice recordings from the MIT license. Only its code/skill methods may be reused under its stated license. Do not import those excluded assets.

## Implementation workstreams (integrate together before full validation)

### 1. Blender runtime and render adapter
- Add a separately versioned Blender runtime image or clearly optional Blender executable.
- Define a strict, versioned JSON shot contract with allowlisted paths, bounded dimensions, FPS, frame ranges, output locations and render budgets.
- Run Blender headlessly in a subprocess with timeout, bounded logs, process cleanup and no arbitrary script paths from user input.
- Persist Blender project, render frames, logs, contact sheets, QA report and final shot under the private job directory.
- Keep existing SVG/FFmpeg path as lightweight fallback; never silently downgrade a requested Blender shot.

### 2. Character and motion asset library
- Support import of licensed rigged assets (e.g. CC0/CC-BY assets after per-asset review) and user-provided Blender/glTF/FBX files.
- Version mesh, rig, materials, actions, face controls and source/license metadata separately.
- Build procedural character templates only for stylized characters; do not claim faithful 3D reconstruction from a single image.
- Add validated motion clips for idle, walk, run, turn, wave, point, hold/grip, handoff, dance, jump, sit, react and talk.
- Add finger chains, gaze, blink, brow, cheek, jaw, visemes and emotion controls to rigs that support them.

### 3. Acting and interaction
- Use sound-first beat sheets and golden poses.
- Animate anticipation, action, settle, overlap, weight transfer and secondary motion.
- Keep limb lengths stable, hands readable and contact distances within a per-shot tolerance.
- Use explicit prop interaction states: approach, reach, touch, grip, transfer, release.
- Validate collisions and foot sliding; report unsupported contact physics as a limitation.

### 4. Look development and effects
- Add reusable lighting rigs, material presets, environment templates, camera/lens presets and color-management settings.
- Add controlled cloth/hair/soft-body/fluid/particle simulations only where the scene needs them.
- Budget effects and samples per shot; GPU simulation/rendering must be capability-checked.
- Keep effects out of faces, subtitles and critical action silhouettes.

### 5. Audio and dialogue
- Retain private per-speaker audio tracks.
- Create one canonical dialogue timeline and derive subtitles and visemes from it.
- Use current Rhubarb adapter first; map its A-H/X cues into face rigs and add language-specific review for Marathi/Hindi.
- Add music, ambience and spot effects with ducking, loudness normalization and clipping checks.
- Record music/SFX provenance and license; procedural sounds are preferred when no licensed track is supplied.

### 6. Quality assurance
- Still gate: silhouette, proportions, face identity, materials, lighting, camera and composition.
- Motion gate: golden poses, arcs, anticipation, overlap, foot contact, limb length, finger visibility, prop contact, collision and temporal continuity.
- Face gate: expression readability, gaze, blink, brows, visemes and dialogue timing.
- Audio gate: speaker isolation, mix balance, loudness, clipping, duration and subtitle sync.
- Delivery gate: frame count, frame rate, dimensions, black/frozen frames, audio/video duration, ffprobe readability and private access.
- A criterion that cannot be observed is UNVERIFIED, not PASS.

## Compute and cost gate

The current Cloud Run renderer is a CPU-oriented job. High-quality Cycles rendering and simulations can take minutes to hours and may need a GPU. First measure actual available Cloud Run CPU/memory/disk and test a short local or CPU proof. Do not provision a paid GPU VM, managed rendering service or paid media provider without separate explicit cost approval. Keep orchestration, TTS and preview storage separate from render compute.

## Rollout order

1. Land this production skill and architecture contract.
2. Implement Blender runtime image + secure render adapter + unit/contract tests.
3. Integrate one reusable licensed stylized 3D character and one 3-second private proof scene.
4. Integrate per-character face controls and Rhubarb viseme mapping.
5. Add reusable motion clips, hand/prop contacts and lighting/effects templates.
6. Run consolidated CI and one private end-to-end proof; review at normal playback speed before enabling Studio UI options.
7. Enable Blender mode only when runtime health, render timing, asset license and QA gates pass.

No production deployment, paid GPU provisioning, TTS synthesis, render job or public upload is part of this roadmap change.

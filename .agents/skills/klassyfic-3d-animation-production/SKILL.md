---
name: klassyfic-3d-animation-production
description: Direct, build, animate, review and finish high-quality Klassyfic 3D character videos with Blender, motion principles, facial acting, hands, contacts, camera, lighting, effects, dialogue, music and measurable QA.
---

# Klassyfic 3D animation production

Use this skill for briefs requiring real 3D characters, detailed acting, complex action, camera choreography, facial micro-expression, hand/object interaction, simulations or cinematic look development. This is a production contract, not a claim that Blender or GPU rendering is already deployed.

## Non-negotiable constraints

- Prefer open-source and self-hosted tools. No paid image/video/TTS provider fallback.
- Never publish a test or preview. Keep all generated assets and previews private.
- Preserve approved dialogue exactly; voice, subtitles and mouth timing derive from the same versioned script.
- Record asset source, license, model/version, voice provenance and music rights in the project manifest.
- Never claim a 3D/high-fidelity capability until the backend, assets and quality checks have actually run.
- Finish integration before consolidated checks and one private proof render; avoid repeated stage-by-stage test renders during implementation.

## Production order

1. **Brief and capability preflight** — language, duration, aspect ratio, frame rate, target fidelity, cast, available CPU/GPU, Blender version, disk, render budget and private-preview policy. Fail early if requested quality cannot be produced on available hardware.
2. **Script and sound-first timing** — lock dialogue, speaker turns, music, ambience and sound-effect beats. Generate private speaker tracks only with an explicitly configured self-hosted voice provider. Never silently select a paid provider.
3. **Character bible** — stable IDs and versions; front/side/three-quarter references; silhouette, proportions, materials, wardrobe, face controls, hands, rig profile, voice profile and provenance. Reuse saved characters.
4. **Storyboard and animatic** — shot duration, screen direction, camera, staging, emotional beat, action, prop contacts, dialogue timing and transition. Approve timing before final animation.
5. **Golden poses** — render key poses in final camera and lighting. Check readable silhouette, balance, line of action, clear hand shapes, face intent, framing and contact before in-betweens.
6. **Character acting** — use pose-to-pose animation, anticipation, follow-through, overlapping action, arcs, weight, squash/stretch where stylistically appropriate, foot contact, eye targets, blink, brows, cheeks, jaw and visemes. Avoid twinned arm motion. Keep limb lengths stable unless deliberate stylized stretch is specified.
7. **Hands and interactions** — specify palm orientation and finger intent; animate individual fingers where rig supports them; validate grip, reach, object contact, collisions and interpenetration. A handoff must show the prop actually transferring.
8. **Environment and look development** — coherent materials, texture scale, key/fill/rim lighting, shadows, depth, atmospheric perspective, camera lens, depth of field and restrained particles/simulation. FX must support the story and remain readable.
9. **Render and finish** — Blender headless render when available; HyperFrames/Three.js for suitable motion-graphics or hybrid shots; FFmpeg/ffprobe for assembly, audio mix, loudness, subtitles, encode and media verification. Keep original assets and checkpointed intermediates.
10. **Independent QA** — inspect golden frames and consecutive-frame contact sheets; measure limb length, joint speed, contact distances, dropped/duplicate frames, black frames, duration, dimensions, audio loudness, dialogue/subtitle sync and mouth cue timing. Report unverified criteria as UNVERIFIED, never PASS.
11. **Private approval** — provide a private preview and concise defect list. Do not upload or publish without explicit user approval.

## Quality gates

- A still must pass before animation; prove the hardest action and longest-held shot before scaling to the whole film.
- Review motion in consecutive frames; sparse thumbnails can hide one-frame flips.
- Keep a named quality contract for macro, meso and micro detail: silhouette/anatomy; clothing/material/environment; eyes, brows, fingers, props and surface details.
- Record target FPS × duration frame count, render engine, samples, denoising, resolution, render time and hardware.
- If no GPU is available, explicitly offer a lower-cost preview tier; do not label a CPU proxy as cinematic final.
- A human must review story rhythm, emotional performance and the actual audio mix.

## Tool routing

- **Blender**: true 3D modelling, rigging, character animation, camera, lighting, simulation and rendering. Use headless Python scripts for reproducibility.
- **Rhubarb Lip Sync**: existing local phoneme/viseme cue source; map cues to facial controls and manually review Marathi/Hindi phonetic timing.
- **FFmpeg/ffprobe**: audio preparation, multi-speaker mixing, ducking, SFX, loudness, subtitles, encode and media probes.
- **HyperFrames + GSAP / Three.js**: deterministic motion graphics, titles, 2.5D/3D graphic scenes and transitions; not a replacement for full 3D character rigs.
- **OpenMontage**: borrow only the checkpointed production-stage pattern; do not copy AGPL-3.0 source.
- **External Blender procedural animation skill**: use MIT-licensed methods and QA concepts from https://github.com/remi-kailli/blender-procedural-animation-skill. Do not copy its example characters, brand assets, films, renders, voice recordings or character files; these are excluded from its MIT code/skills license.
- **FFmpeg Skill**: use probe → plan → execute → verify discipline from https://github.com/kajisho5/ffmpeg-skill; verify current source and license before importing code.

## Runtime reality check

The current Klassyfic renderer has a procedural SVG character path, multi-character staging, Rhubarb cues, FFmpeg audio/video finishing and optional HyperFrames scene composition. That path is not a Blender 3D character renderer. Do not claim Blender rendering, realistic skin/hair/cloth, advanced finger rigs, contact physics or cinematic Cycles quality until a Blender runtime and tested assets/rigs are integrated and exercised.

Cloud Run CPU is suitable for orchestration and lighter deterministic rendering, not an assumed substitute for a GPU workstation. GPU rendering requires a separately verified GPU environment and an explicit cost/availability decision.

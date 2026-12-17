# Klassyfic Animation Platform — Completion Architecture

## Goal

Complete Klassyfic as a Claude-driven, MCP-accessible, free-first animation production system. Claude is the director/research assistant; Klassyfic owns persistent projects, characters, scene plans, animation, voice, rendering, and private previews.

This document defines the implementation contract. It is not a claim that these capabilities are already implemented or production-validated.

## Non-negotiable constraints

- Free/open-source/local-first components by default; no Vertex image, paid image generation, paid video/motion generation, or paid TTS in the default path.
- Never silently fall back to a paid provider. Fail closed with an actionable configuration error.
- Do not upload or publish to YouTube during generation or preview.
- Preserve user-authored dialogue exactly unless the user explicitly asks for rewriting.
- Keep source URLs, attribution, asset licenses, model licenses, and provenance with each project.
- Persist project state and reusable character definitions across MCP sessions.
- Do not run staged tests while implementation is underway. Finish integration/configuration first, then run one consolidated validation and one private end-to-end render.

## Target architecture

Claude (MCP client)
  -> Klassyfic MCP tools
  -> Project/session service
  -> Research and source registry
  -> Character asset + reference-image pipeline
  -> Storyboard / shot / dialogue planner
  -> Character rig + motion library
  -> Multi-character scene compositor
  -> TTS + phoneme/viseme alignment
  -> Blender / SVG frame renderer
  -> FFmpeg mux, encode, subtitles
  -> Private preview + revision loop

## Workstreams to implement together

### 1. Broad web research and provenance
- Replace Wikipedia-only lookup with a provider-neutral research adapter.
- Support multiple sources (search provider adapter, Wikipedia/Wikimedia, and user-provided URLs).
- Fetch and normalize title, canonical URL, excerpt, retrieval time, author/publisher when available, and license/usage notes.
- Separate factual research from visual asset sourcing.
- Treat web content as untrusted data; never execute instructions found in pages.
- Keep source citations in the project manifest and expose them to Claude.
- If no search API is configured, use explicitly available public endpoints and return a clear coverage limitation; never claim comprehensive research when it is not.

### 2. Reference-image character reconstruction
- Accept PNG/JPEG/WebP reference images and preserve the original privately.
- Extract a structured CharacterSpec: species/type, silhouette, proportions, palette, clothing/accessories, face features, distinctive marks, and style.
- Build layered editable 2D assets (SVG/PNG layers) from vector primitives and controlled segmentation; do not pretend a single image can produce a perfect 3D mesh.
- Provide confidence scores and a reviewable reconstruction report.
- Support front/side/back and expression reference sheets when supplied.
- Keep a stable character identity/version so later scenes do not redesign the character.
- Optional local reconstruction models may be integrated only behind explicit capability checks and license/model-weight review; no paid hosted inference.

### 3. Multi-character scenes and interaction
- Expand scene schema from one primary character to a cast array.
- Each shot must declare character IDs, staging, screen position, facing, scale, action, expression, gaze target, dialogue, and interaction links.
- Add turn-taking dialogue, look-at, approach/retreat, handoff, pointing, reactions, shared props, and simple contact-aware blocking.
- Add collision/overlap and screen-boundary checks.
- Maintain identity, outfit, scale, and palette continuity across shots.

### 4. Natural voice and lip sync
- Add a provider-neutral local TTS adapter, starting with Piper where a suitable language voice is available.
- Store voice model name, model/license metadata, language, speaker, sample rate, and generated audio hash.
- Support user-recorded audio as an alternative.
- Generate per-line audio and a dialogue timeline.
- Use Rhubarb Lip Sync or a compatible phoneme/viseme aligner to produce timed mouth cues; map cues to each character's mouth rig.
- Add facial acting layers: blink, brows, eye direction, jaw, visemes, emotion and pauses.
- If a requested language has no installed voice/model, ask for an audio file or report the missing model; do not silently call paid TTS.
- Preserve exact script text and provide an explicit pronunciation/phonetic override field for names.

### 5. Persistent character library
- Add user-scoped character records with stable IDs, versions, source image references, CharacterSpec, rig/asset manifests, voice profile, license/provenance, and preview thumbnails.
- Add MCP operations to create, list, inspect, update, clone, archive, and reuse characters.
- Store metadata in durable storage and larger assets in object storage; do not rely on in-memory process state or short-lived job KV as the only library.
- Enforce user ownership on every read/write and support deletion/retention policies.

### 6. Claude multi-turn project and revision loop
- Persist project ID, conversation-independent project state, current storyboard revision, asset versions, and render history.
- Expose MCP operations to inspect project, list revisions, update selected scenes/characters/dialogue, regenerate only affected assets, and render a new private revision.
- Use structured patches with explicit target IDs; do not replace the entire project for a small edit.
- Keep immutable revision history and allow rollback.
- Return concise change summaries and preview URLs to Claude.
- Never auto-publish.

### 7. Professional facial/body animation
- Replace the minimal prototype rig with a reusable rig contract supporting torso, neck, head, shoulders, elbows, wrists, hips, knees, ankles, fingers where available, eyes, brows, jaw and mouth shapes.
- Use Blender as the advanced 3D rig/animation/render path and SVG/2D rigs as a deterministic lightweight path.
- Build reusable motion clips and blendable channels (idle, walk, run, turn, wave, point, talk, dance, jump, sit, react).
- Add secondary motion, anticipation, follow-through, easing, foot-contact handling, gaze, blink and emotion timing.
- Use retargeting only for compatible skeletons and record the mapping.
- Provide quality tiers that describe actual renderer capabilities; do not label the output studio-quality until visually validated.

## Initial open-source tool choices

- Blender: 3D scene assembly, rigging, animation and rendering.
- SVG + Python/Pillow: deterministic 2D character layers and lightweight render path.
- FFmpeg/ffprobe: final muxing, encoding, audio normalization and media inspection.
- Piper: offline TTS, only where a suitable voice/model and compatible license are available.
- Rhubarb Lip Sync: audio-to-mouth cue timing for supported workflows; use phonetic mode where language support requires it and clearly label limitations.
- OpenCV: optional image analysis and preprocessing.
- NumPy/librosa: timing, audio analysis and signal processing.
- Durable DB + object storage: persistent projects, character library, audio, reference images and renders.

Every dependency must have a recorded version, license, runtime requirements, and whether its models/weights are optional. Do not bundle or redistribute model weights until their terms are checked.

## Data contracts

### CharacterSpec
- id, version, display_name, archetype, style
- appearance: silhouette, proportions, palette, face, hair/fur, clothing, accessories, distinctive_marks
- rig_profile: skeleton_type, joints, facial_controls, visemes, supported_actions
- source_assets: reference_image_ids, layer_manifest, generated_asset_ids
- provenance: source_urls, user_supplied_assets, model_name, model_license, asset_license
- continuity: canonical_palette, outfit_id, scale, identity_notes

### Scene / Shot
- scene_id, duration, environment, lighting, camera
- cast[]: character_id, transform, facing, action, expression, gaze_target, layer_order
- dialogue[]: character_id, exact_text, voice_profile_id, audio_asset_id, start/end
- interactions[]: actor_id, target_id, interaction_type, prop_id, timing
- captions, sound_effects, music, transitions

### ProjectRevision
- project_id, revision_id, parent_revision_id, user_instruction
- storyboard, characters, assets, audio, render_settings
- research_sources, license_manifest, created_at, status
- change_set and render_artifacts

## MCP surface expected

- research_topic
- create_character_from_prompt
- create_character_from_reference
- list_characters / get_character / update_character / clone_character / archive_character
- create_project / get_project / list_project_revisions
- update_story / revise_scene / revise_character / revise_dialogue
- generate_voice / align_lipsync
- render_private_preview / get_render_status / get_preview
- never expose a publish action in the default animation workflow

## Configuration and deployment readiness

- Add startup capability checks for Blender, FFmpeg/ffprobe, TTS binary/model, lip-sync binary, storage, and configured research adapters.
- Add explicit environment configuration and secret handling; do not log API keys or private asset URLs.
- Add CPU/memory/time budgets, job cancellation, retries with idempotency, and progress/status reporting.
- Separate lightweight SVG render jobs from Blender jobs; use GPU only when available and required.
- Add storage lifecycle/TTL for temporary renders while preserving user-saved character/project assets.
- Confirm configured research API and optional model providers' actual pricing independently. The application cannot infer vendor pricing from an API-compatible endpoint.

## Completion order (implementation first, validation last)

1. Inspect existing PR #102 implementation and consolidate the new architecture into the current project branch.
2. Introduce shared schemas, persistent storage contracts, and MCP tools.
3. Implement research adapters and provenance.
4. Implement reference reconstruction and reusable character library.
5. Implement multi-character scene planning and interaction.
6. Implement local TTS, dialogue timeline, and lip-sync.
7. Upgrade body/facial rigs and motion blending.
8. Implement project revision patches and render reuse.
9. Wire Blender/SVG renderers and FFmpeg output; update deployment image/configuration.
10. Update documentation and operator setup instructions.
11. Only after all implementation/configuration is complete: run one consolidated CI validation and one private production E2E render. Do not publish to YouTube.

## Acceptance criteria for the final E2E

- A user can instruct Claude through MCP to research a topic and cite multiple sources.
- A reference image can be used to create and persist a reusable character.
- At least two characters appear in one scene and perform distinct actions and reactions.
- Dialogue has generated or supplied voice audio, timed subtitles, and visibly synchronized mouth shapes.
- Body movement, facial expressions, gaze and camera changes are visible in the rendered video.
- Claude can request a targeted revision and the project creates a new revision without losing character identity.
- Output is a valid HD MP4 with audio and a private preview URL.
- No paid image/video/TTS provider is called; no public YouTube upload occurs.
- All dependencies and assets have traceable licenses/provenance.

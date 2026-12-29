# Klassyfic Studio — Instruction-Driven Video Creation Architecture

## Product goal

Klassyfic Studio is the user's own conversational creative workspace: the user writes the script and gives instructions inside the portal, attaches optional reference images, and receives an animated video in that same portal. The user should not need Claude or ChatGPT to prepare a separate prompt or manifest.

The portal is the product surface and the source of truth for the project, script, references, characters, scenes, revisions, render status, and private previews.

## User workflow

1. Create a project and enter a natural-language instruction or a complete script in the portal.
2. Optionally attach one or more reference images for characters, locations, objects, or visual style.
3. Ask Klassyfic to research named real-world or historical subjects when useful. Research must retain source URLs, distinguish verified facts from creative interpretation, and never silently invent historical details.
4. The planner turns the script/instructions into an editable storyboard: scenes, duration, narration/captions, characters, backgrounds, actions, expressions, camera framing, and transitions.
5. The character builder creates reusable, editable character rigs from text descriptions, research notes, and/or image references. Character definitions must be data-driven; no fixed Fox, Hanuman, or other sample character may be required by the rendering pipeline.
6. The animation renderer turns scene and character data into actual frame-by-frame motion and assembles a video.
7. The portal shows progress, storyboard, character previews, render status, and a private MP4 preview. Users can request changes conversationally and render a new revision.
8. Publishing to YouTube is a separate, explicit user action. Generation and preview must never publish automatically.

## Core architecture

### A. Portal conversation and project workspace
- Replace the current topic-only brief with a project conversation/editor that accepts full scripts and iterative natural-language instructions.
- Support script paste/edit, reference-image upload, aspect ratio, target duration, language, visual style, audio preferences, and project history.
- Keep generated plans visible and editable before rendering.
- Persist project state and revisions under the authenticated user; do not expose another user's assets or previews.

### B. Research and reference understanding
- Add a research adapter that can search the public web for user-requested subjects and return concise sourced facts.
- Store source title, URL, retrieval timestamp, and which storyboard/character facts rely on each source.
- Add image upload and image-analysis adapter for user-provided references. Extract visible appearance attributes and a structured visual description; do not assume web search is needed for a supplied image.
- Treat user-provided reference images as creative input, not proof of historical accuracy or rights ownership.
- If research is unavailable or evidence conflicts, surface uncertainty in the project rather than fabricating details.

### C. Script-to-storyboard planner
- Convert the user's script into a validated, structured scene plan.
- Preserve the user's dialogue and intended story; only rewrite when asked.
- Resolve characters, locations, props, actions, expressions, narration, subtitles, scene timing, and continuity.
- Support revisions such as “make the character wave in scene 2” without regenerating unrelated scenes.
- Keep planning/provider interfaces replaceable. Do not hardwire a specific paid model or provider into the renderer.

### D. Generic character generation and rigging
- Replace sample-character-specific drawing logic with a generic character schema: identity, style, palette, silhouette, head, torso, limbs, facial features, clothing/accessories, and rig/anchor points.
- Convert text descriptions and reference-image observations into editable vector/SVG or layered procedural assets.
- Generate animation-ready body-part layers and a rig, not a single flattened picture.
- Support reusable character IDs across scenes and projects, with consistent proportions, colors, costume, and face.
- Provide a clear fallback when a reference cannot be faithfully converted into a procedural rig. Do not claim that arbitrary images can be perfectly reconstructed.
- Keep sample characters strictly as test fixtures/examples; no sample character should be the default or a required production dependency.

### E. Animation and video rendering
- Drive animation from generic rig + action data + scene environment; support per-character movement, facial expression, lip/mouth movement when narration is present, and scene-level timing.
- Generate real frame changes and visible character motion. Static cards, zoom/pan-only images, and decorative background motion do not count as character animation.
- Keep provider-free procedural/vector rendering as the default path. Do not call Vertex image generation, paid AI image generation, paid AI motion/video generation, or paid TTS in this path.
- Audio must be an explicit project choice. Local generated instrumental audio or silence can be used without external paid calls. Spoken narration requires a separately approved provider or a genuinely local speech engine; do not silently call paid TTS.
- Support 16:9, 9:16, and 1:1 outputs with HD rendering and private preview.

### F. Portal orchestration and renderer contract
- The portal backend owns project state, planning, asset grants, render jobs, revisions, and private preview authorization.
- The renderer receives a validated, versioned scene/character manifest. It must not contain product-specific characters or story assumptions.
- Validate uploaded files, URLs, sizes, media types, and per-user access. Keep secrets server-side.
- Render jobs must be observable and recoverable; expose queued/rendering/preview_ready/failed states and actionable errors.

## Non-goals and guardrails

- Do not turn this into a prompt-export workflow that requires the user to switch to Claude/ChatGPT.
- Do not require a fixed Fox or Hanuman character, a fixed story template, or a fixed set of visual themes.
- Do not publish to YouTube automatically.
- Do not label an output as animated unless characters/objects visibly move across frames.
- Do not describe the whole product as free without distinguishing local procedural generation from any optional model, hosting, research, or speech costs. The default media-render path must avoid paid image/video/TTS calls.

## Existing-code audit (2026-12-17)

- `src/studio-page.ts` currently presents a topic/brief form, one Paper Cut style, a short list of durations, an optional main-character text field, and private render controls. It is not yet a conversational script workspace and has no reference-image upload or web-research flow.
- The earlier Fox-specific `renderer/story-paper-cut.mjs` prototype has been removed from the codebase and production image.
- The earlier Bal Hanuman-specific `renderer/paper-cut-character.mjs` prototype has been removed from the codebase and production image.
- `renderer/server.mjs` now uses the generic character schema for the new character path; the named Fox/Hanuman render paths were removed.
- The existing renderer and portal should be evolved incrementally behind versioned contracts; do not replace working OAuth, private preview, Cloud Run dispatch, or YouTube rights controls unnecessarily.

## Delivery workstreams

1. Portal project/chat/script editor, image upload, and project persistence.
2. Research and reference-image analysis adapters with source/asset provenance.
3. Script planner and versioned storyboard schema.
4. Generic character description, vector construction, and rig generation.
5. Generic animation runtime and multi-scene renderer integration.
6. Private preview, revision/edit loop, and user-visible job progress.
7. One consolidated end-to-end acceptance run after integrated implementation.

## Acceptance criteria

- A user can enter a complete script in the portal and generate a private animated preview without leaving the portal.
- A user can upload a reference image and request a character based on it.
- A user can describe an arbitrary new character in text; the engine is not restricted to bundled sample characters.
- A real-world subject can trigger sourced research, with citations/provenance available in the project.
- The storyboard contains multiple scenes and can be edited by natural-language follow-up.
- Character identity remains consistent across scenes; body parts/expressions/actions visibly animate.
- The MP4 is validated for dimensions, duration, video stream, and selected audio behavior.
- No paid Vertex image, AI motion/video, or TTS endpoint is called in the default provider-free render flow.
- Preview remains private and no YouTube upload occurs unless the user explicitly chooses it.

## Implementation added in this branch

- Studio form now accepts a full script/instruction (up to 20,000 characters), additional natural-language creative directions, an optional PNG/JPEG/WebP reference image (5 MiB), and a character description.
- The topic-video orchestrator can search Wikipedia for a small set of public source snippets, then call the configured free-only OpenAI-compatible multimodal model to produce a structured character specification and scene plan.
- User-supplied script text is checked against the concatenated scene narration. If the planner changes or omits words, the job is rejected rather than silently replacing the script.
- Reference images are sent to the configured free vision-capable model and retained in the authenticated user's KV namespace with the job's 30-day TTL.
- Paid fallback is explicitly disabled for this Studio planning call, regardless of whether paid credentials/fallback settings exist. The default animation render does not invoke paid image or AI-motion providers. Optional speech uses the self-hosted asynchronous Indic Parler queue, with an explicit experimental Mithi v2 Flash path and no paid TTS fallback.
- Renderer accepts `generic_character` and `multi_character` modes, validates reusable character specifications, and renders procedural vector frames with action/expression animation, timed interactions, and per-scene environments. Multi-character scenes support up to four cast members. The hard-coded Fox and Bal Hanuman source files and tests were deleted.
- Studio now lists the authenticated user’s saved characters, exposes a scene-by-scene editor for narration/captions/duration/action/expression, and supports free-provider-only natural-language scene revisions. Indic Parler speech uses an asynchronous queue with resumable polling; Mithi v2 Flash remains an explicit experimental self-hosted choice. Added regression tests for these paths.

## Explicit remaining product gaps

This branch is a substantial first integration, not a claim that a complete Claude-equivalent assistant is already production-ready:

- The AI endpoint must be configured in Cloudflare Worker secrets/vars. It must support JSON chat completions; reference-image mode additionally requires vision/multimodal support. Studio fails closed and does not use paid fallback. The application cannot verify vendor pricing: configure an endpoint independently confirmed as free or self-hosted; app-reported provider cost is unknown, not guaranteed zero.
- Research currently uses Wikipedia search only. It is not broad Internet research, and source material must still be reviewed.
- The procedural character rig supports up to four cast members with timed interactions, but remains a stylized 2D system. It does not reconstruct arbitrary image anatomy or detailed costumes with pixel-level fidelity.
- Reference images guide the free vision model's structured description; they are not converted pixel-perfectly into layered skeletal rigs.
- The default output remains local instrumental audio plus optional subtitles. Spoken narration is available through self-hosted Indic Parler; Mithi v2 Flash is experimental and needs deployment plus measured Marathi latency/quality before production use. No paid TTS fallback is allowed.
- Scene transitions support cuts and FFmpeg-rendered fade/dissolve/slide options; HyperFrames falls back to FFmpeg when a non-cut transition is selected.
- The portal still needs a persistent multi-turn project chat and project-history navigation to match the full conversational product vision. Saved characters, scene editing, and natural-language scene revisions are now exposed in Studio.
- Production acceptance still requires CI, a deployed free vision model configuration, one private end-to-end render, and visual inspection of the actual MP4 before any production-readiness claim.

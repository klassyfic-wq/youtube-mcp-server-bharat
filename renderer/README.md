# External FFmpeg renderer

This is a separate container runtime. Cloudflare Workers remain the MCP/control plane; they should not perform long-running FFmpeg jobs.

## Run

```sh
docker build -t klassyfic-video-renderer ./renderer
docker run --rm -p 8787:8787 \
  -e RENDERER_SHARED_SECRET='replace-with-a-long-random-secret' \
  -e ASSET_HOST_ALLOWLIST='youtube-mcp-server-bharat.klassyfic.workers.dev' \
  -v renderer-data:/data klassyfic-video-renderer
```

The runtime requires persistent storage mounted at `/data`. On Cloud Run, mount a Cloud Storage bucket at this path; see [Cloud Run notes](./cloud-run/README.md). This repository change does not deploy GCP resources.

## API

All endpoints require `Authorization: Bearer <RENDERER_SHARED_SECRET>`.

- `GET /health` returns `capabilities.blender3d: true` only when the Blender executable and fixed scene script are configured in the renderer image. Studio refuses Blender requests until this capability is advertised.
- `POST /render` with `{ "jobId": "...", "manifest": { ... } }` returns HTTP 202 immediately.
- `GET /jobs/:jobId` polls queued/rendering/preview_ready/failed status.
- `GET /preview/:jobId` returns the MP4 once ready.
- `POST /preview/:jobId` accepts a validated replacement manifest plus optional edits and queues a private revision; the legacy subtitle SRT edit shape remains supported.

Manifest scenes require sequential `startSeconds`/`durationSeconds`. Provider-backed scenes use HTTPS `imageUrl`/`audioUrl` assets from hosts in `ASSET_HOST_ALLOWLIST`; provider-free programmatic and character scenes use validated visual specifications and optional audio URLs. Redirects are rejected. FFprobe measures audio; scene visuals and audio are padded or extended to remain aligned. Captions are re-timed proportionally to narration word count. Scene clips are concatenated and SRT subtitles are burned into the preview. Character mouth cues are separately aligned per speaker with local Rhubarb Lip Sync.

## Google Cloud media generation

Cloud Run provides Vertex AI Gemini image generation and Marathi Cloud Text-to-Speech. See [Cloud Run deployment and Terraform](./cloud-run/README.md).

## Cloud Run Jobs mode

For Cloud Run, set `RENDER_EXECUTION_MODE=cloud-run-jobs` and configure `CLOUD_RUN_PROJECT`, `CLOUD_RUN_LOCATION`, and `CLOUD_RUN_JOB` on the private HTTP dispatcher. It persists the manifest to `/data`, then invokes the Cloud Run Jobs v2 API using the attached runtime identity. Run the same image as a Cloud Run Job with `RENDER_JOB_ID` supplied as an execution environment override; that process renders synchronously to completion and exits. The dispatcher service and Job must mount the same persistent Cloud Storage bucket at `/data`. See [Cloud Run deployment notes](./cloud-run/README.md) for IAM and deployment requirements.

## Important limits

- This is a renderer adapter, not a managed/free hosting deployment.
- Job metadata is persisted under `/data/jobs/:jobId.json`; MP4 previews are persisted under `/data/:jobId/preview.mp4`. Both require the same persistent volume to be mounted in the dispatcher and worker.
- Local mode still renders asynchronously after HTTP 202 and is intended for local development only. Cloud Run Jobs mode dispatches a separate one-shot worker.
- Worker termination before writing a terminal status can leave a record in `rendering`; Cloud Run execution reconciliation marks terminal executions without a persisted preview as failed when status is polled.
- Submissions, edits, and worker execution are serialized with an in-process per-job mutex. This is not a distributed lock: it does not coordinate separate dispatcher instances or separate Cloud Run Job executions. Use a single dispatcher instance and prevent duplicate Job dispatches operationally until a storage-backed lease/atomic conditional-write coordinator is implemented and integration-tested.
- Scene transitions currently render as hard cuts; transition-specific xfade support remains future work.
- Scene transitions currently render as hard cuts. Scene revisions are submitted by authenticated MCP tools as validated manifest snapshots. Do not expose the renderer publicly without TLS, rate limiting, a strong secret, and a persistent volume.


## Programmatic animation mode (no AI media provider)
A manifest may set `renderMode: "programmatic"` and provide each scene with a `visualTheme` from `baby-sunrise`, `mother-baby`, `flower-garden`, `moon-clouds`, `sleeping-baby-rainbow`, or `generic`, plus bounded `narrationText` and optional `onScreenText`. The renderer draws animated geometric motion graphics with FFmpeg and synthesizes a soft instrumental audio bed locally; it does not call Vertex AI, Cloud TTS, or an image-to-video provider. This mode is suitable for stylized motion graphics, not photorealistic AI footage or natural spoken narration. Marathi subtitles are generated from the scene narration text. AI-motion flags are rejected in this mode to prevent accidental paid generation.


## Generic character animation mode (provider-free media rendering)

A manifest may set `renderMode: "generic_character"` and provide sequential `voiceoverTracks` with:
- `narrationText` and optional `onScreenText`
- a validated, data-driven `characterSpec` (name, archetype, palette, appearance, proportions, and optional source provenance)
- optional `characterAction`: `idle`, `wave`, `talk`, `walk`, `run`, `jump`, `dance`, or `point`
- optional `characterExpression`: `happy`, `sad`, `surprised`, `angry`, `thinking`, or `neutral`

The renderer creates 24-fps SVG character frames and per-scene procedural environments (meadow, forest, city, space, beach, room, mountain), rasterizes them with `rsvg-convert`, and encodes HD H.264 MP4 with FFmpeg. When no audio URL is supplied it creates a local instrumental bed. This path does not call Vertex image generation, paid image/video generation, Cloud TTS, or AI motion services.

The `characterSpec` is intentionally independent of any named character. A free-only multimodal planning model can produce it from a text description and an optional reference image; the renderer validates and animates the resulting structured rig. The built-in deterministic description helper is only a basic fallback/prototype: it selects a limited set of archetypes and appearance traits. It is not a general-purpose image-to-rig reconstruction system and does not guarantee a faithful reconstruction of arbitrary images. The current rig is a stylized 2D starter, not photorealistic animation.

The optional four-corner suspension demo uses fixed four-step semi-implicit spring integration per output frame. At bounded travel stops it removes outward corner velocity to avoid accumulating spring energy; it remains a deterministic spring-damper demonstration, not a full tire/contact vehicle solver.

## Persistent character library and version history

The private character library is stored below `/data/characters/<owner-hash>/`. Each save creates an immutable JSON snapshot under `versions/<character-id>/<8-digit-version>.json`; the latest record is also available as `<character-id>.json`. Reference images are stored as version-specific PNG/JPEG/WebP assets so a later reference upload does not overwrite an earlier version. Deleting a character removes its snapshots and associated reference-image files. Writes are serialized within each renderer process; until a storage-backed distributed lock is deployed, run the character-library API through a single renderer service instance to prevent cross-instance version races.

Authenticated MCP operations are exposed as `save_animation_character`, `list_animation_characters`, `get_animation_character`, `list_animation_character_versions`, `get_animation_character_version`, and `delete_animation_character`. The renderer API also exposes owner-scoped GET routes for character version lists and individual versions. Storage durability and access permissions still depend on the deployed shared `/data` volume.

## Optional HyperFrames composition runtime

Set `renderRuntime: "hyperframes"` on a render manifest to compose the rendered scene clips on a deterministic HTML timeline using the pinned HyperFrames CLI. The default remains the existing FFmpeg join path. Both paths use FFmpeg for final subtitle burn-in, encoding and probing. HyperFrames is installed in the renderer image with its headless browser; no hosted render API or paid account is used.

## Optional Mithi v2 Flash TTS

The separate private service in `infra/mithi-tts` provides Mithi v2 Flash for Marathi, Hindi and English. Configure `MITHI_TTS_API_URL`, `MITHI_TTS_API_KEY` and optionally `MITHI_TTS_VOICE` on both the renderer dispatcher and Cloud Run Job to select it. When Mithi is configured, it is preferred over the existing Parler endpoint; a failed Mithi request fails closed and does not fall back to another or paid provider. Deploy and benchmark it separately before configuring production traffic.

See `docs/video-production-pipeline.md` for the OpenMontage-inspired stage workflow and rollout gates.

## Self-hosted local speech and lip sync

The renderer image includes local Piper support, FFmpeg mixing, and Rhubarb Lip Sync. The private Indic Parler service supports Marathi (`mr-IN`), Hindi (`hi-IN`) and Indian English (`en-IN`) through the Cloud Run deployment script in `infra/indic-tts`. MCP voice tools include speaker-track synthesis, dialogue mixing, per-character lip-sync alignment and speaker-track removal for ongoing revisions. The Studio portal can optionally run a self-hosted voice pass after the initial silent preview; it creates per-character tracks and Rhubarb mouth cues when the planned speaker dialogue exactly covers the scene narration, otherwise it synthesizes a narration voice-over. The TTS service is IAM-protected and also checks its API key; the renderer obtains a short-lived Cloud Run identity token for each request. Multi-speaker scenes store individual voice tracks, mix them locally, and attach per-speaker mouth cues before the private re-render. A single-character dialogue track is attached directly to the scene audio artifact. English alignment uses Rhubarb's PocketSphinx recognizer; Marathi and Hindi use its phonetic mode and should be reviewed for timing and mouth-shape accuracy.

Changing narration or speaker dialogue after speech has been generated requires regenerating the affected voice track(s), mixing multi-speaker dialogue again, and re-aligning lip sync before queuing the revised render. This prevents an edited script from silently retaining stale speech audio.

### Optional Edge TTS provider

The renderer image includes the pinned Edge TTS CLI in an isolated Python virtual environment. Studio can explicitly select Edge TTS for Marathi (Aarohi/Manohar), Hindi (Swara/Madhur) or Indian English (Neerja/Prabhat), or retain the configured self-hosted provider with automatic selection. Edge TTS uses an unofficial online service integration; it is not offline, does not provide an SLA, and may be subject to upstream availability or service terms. The explicit provider choice fails closed if synthesis fails and never falls back to a paid provider.

## Portal AI configuration and limitations

The Studio orchestration flow requires `AI_FREE_API_URL`, `AI_FREE_API_KEY`, and `AI_FREE_MODEL` to point to an OpenAI-compatible chat-completions endpoint whose selected model supports JSON output. If a reference image is uploaded, that model must also support OpenAI-compatible `image_url` multimodal input. The Studio call explicitly disables paid fallback even if paid credentials are configured. If the configured endpoint is missing or fails, the job fails closed and no paid model is called. The application cannot verify the vendor's pricing or quota terms: configure an endpoint you have independently confirmed is free or self-hosted. The app reports unknown provider cost rather than falsely asserting that every endpoint named AI_FREE costs zero.

The current research adapter performs a small public Wikipedia search and returns source URLs/snippets for context. It is a starting point, not comprehensive web research or a guarantee of factual correctness. Spoken narration is not generated in this provider-free path: the MP4 uses local instrumental audio and script captions. Do not imply that a narrated voice track exists unless a separately approved speech engine is integrated.

## Editable rig motion, multi-character interaction and framing

Custom vector parts may define one `motion` channel or up to six unique `motions` channels. Supported channels include bob, sway, wave, walk, blink, talk, tail, jump, dance, turn, point and sit. Motion channels are blended for the current scene action; parent pivots let child parts inherit torso, shoulder, elbow, hip or neck transforms. Pupil parts can set `gaze: true` and follow horizontal or vertical gaze offsets. Expression visibility and A-H/X viseme layers remain independently addressable.

Multi-character scenes support up to four cast members. Interaction cues affect both participants: the actor performs the requested approach/wave/point/reaction and the target receives a corresponding expression and gaze response. Portrait and square layouts use cropped aspect-aware viewports rather than stretching the character artwork. In vector multi-character mode, handoff remains a directed pointing/reaction beat. In Blender 3D mode, handoff interactions create a generic prop, attach it to each participant wrist with a timed constraint transfer, automatically cue grip/release hand poses unless an explicit hand cue overrides them, and support release gravity, damped ground bounce and deterministic loose-prop collision resolution.

## Private Indic TTS service authentication

The optional self-hosted Indic TTS Cloud Run service is deployed without unauthenticated access. The renderer invokes it using a short-lived identity token from the Cloud Run metadata server and a separate API key stored in Secret Manager. The deployment script grants `roles/run.invoker` only to the renderer service identity. The service uses one warm CPU instance because its upstream batch queue is in-memory; idle compute charges continue while that instance is provisioned.


## Blender 3D character mode (provider-free)

A manifest may set `renderMode: "blender_3d"` and provide a validated `characterSpec`, `characterAction`, `characterExpression`, and optional `backgroundSpec` on each scene. The renderer launches the pinned container's Blender executable in background mode with a fixed, repository-owned Python scene script; user input is JSON data only and is never executed as Python. The script builds a stylized 3D lead rig plus up to three independent cast rigs, with separate shoulder, elbow, wrist, hip, knee and ankle pivots, independently curled proximal/distal finger joints, subtle MCP finger fan and curl-responsive thumb opposition, timed hand poses, facial expression and viseme cues, procedural materials, environment props and shot-level camera choreography (wide, medium, close-up, over-shoulder, orbit and tracking). Eight lighting looks include cinematic, warm, night, magic, studio, dramatic, softbox and golden-hour. Studio exposes character-targeted camera focus and an editable timeline of up to eight shots per scene, plus up to twelve smooth camera path cues with 2–12 waypoints each, six reusable rig proportion profiles, lighting presets, particles, left/right gestures and custom five-finger curl values. Cycles CPU rendering produces PNG frames; FFmpeg combines them with the scene audio and existing subtitle pipeline.

- Supported actions: idle, wave, talk, walk, run, jump, dance, point, turn and sit.
- Supported expressions: happy, sad, surprised, angry, thinking and neutral.
- Scene duration is limited to 30 seconds; frame rate is 24 or 30; dimensions follow the validated 720p/1080p manifest.
- Blender renders on CPU in the current Cloud Run Job; this is not a GPU render farm. Long scenes can be slow and are subject to the Cloud Run Job's total execution budget.
- This is a procedural starter character, not an imported production humanoid rig or photorealistic model. Reusable stylized/chibi/heroic/athletic/long-limbed/miniature proportion profiles are available; custom licensed Blender rig retargeting, advanced skin/hair/cloth shaders, full rigid-body simulation and production facial shape-key libraries remain follow-up work.
- Blender mode never enables paid AI image, video or motion providers. Existing local speech and per-scene dialogue assets remain the audio path. Rhubarb A–H/X viseme cues are applied independently to the lead and each cast rig; timed expression cues blend brow and mouth shapes, while deterministic pupil gaze shifts, bounded smooth micro-saccades and blink pulses add subtle facial micro-motion.
- The output is a private preview only. No public upload is performed.


#### Per-scene soundscape mixing

Private scene revisions can accept licensed WAV/MP3 music, ambience and SFX tracks with independent start offsets and gain. The local FFmpeg mixer keeps dialogue as the foreground, applies optional dialogue-sidechain music ducking, and stores the resulting audio artifact privately. Studio exposes per-role file upload and gain controls plus a dialogue-only restore action. The soundscape API also supports bounded per-track fade-in and fade-out envelopes; a fade-out requires an explicit track duration. External tracks remain the user's responsibility to license; no paid music or sound-effect provider is called.

## Blender 3D multi-character cast

Blender scenes accept a lead character plus up to three additional cast members through the `actors` array. Each cast member has a unique safe ID, independent root placement and scale, its own action/expression, optional timed action cues, a per-character skin/hair/clothing/accent palette, and a dialogue text window. The renderer duplicates the articulated lead rig into independent object/action data for each cast member, then animates each duplicate on its own timeline. Timed dialogue opens that speaker's mouth while the dialogue window is active. This is a procedural rig-cloning path, not an imported humanoid retargeting system. Speaker-specific Rhubarb visemes, timed expressions and per-character action cues are applied to each clone.

Example cast entry:

```json
{
  "id": "friend",
  "action": "wave",
  "expression": "happy",
  "positionX": -2,
  "scale": 0.78,
  "dialogue": "Namaskar Mitra!",
  "dialogueStartSeconds": 1.2,
  "dialogueDurationSeconds": 1.4,
  "palette": {
    "body": "#d9a06c",
    "hair": "#342b2a",
    "clothing": "#4e79a7",
    "accent": "#f0c45b"
  },
  "actionCues": [
    { "action": "talk", "startSeconds": 1.2, "endSeconds": 2.6 }
  ]
}
```


#### Automated media QA gates
The private-render QA pass uses ffprobe to require both video and audio streams, a finite duration, and the requested resolution/frame rate. FFmpeg signalstats samples frame luminance and per-frame luma range at one frame per second and reports observed minimum, mean and maximum values; optional policy bounds can reject unusually dark, overexposed or near-flat low-contrast samples. FFmpeg diagnostics reject black segments lasting at least one second, frozen segments lasting at least three seconds, audio whose measured mean level is at or below -65 dBFS, and peaks above -0.1 dBFS. The final joined duration is checked against the sum of the actual scene durations, and separately reported audio/video stream durations must align within the configured tolerance. These are technical delivery gates, not a substitute for listening, watching, checking dialogue intelligibility, or reviewing creative quality. Intentional black frames and very quiet sound design may require a human review and an adjusted policy rather than silently bypassing the checks.


The procedural rig exposes actor-scoped two-bone arm and leg IK cues. Arm targets use scene-space X/Z with optional elbow pole vectors; leg targets use sagittal Y/Z foot positions with optional knee pole vectors. Both solvers blend into existing action poses, and leg IK counter-rotates the ankle to help preserve foot orientation during a planted-foot reach. This is deterministic analytic IK over the procedural pivots, not imported-skeleton retargeting or full contact-aware locomotion.

Facial acting combines per-speaker viseme mouth shapes, brow pose changes, deterministic blink envelopes, subtle pupil gaze shifts, and expression-driven eyelid tension (e.g. soft happy squint, tighter angry squint, and widened surprise). These are procedural stylized facial controls rather than a scanned blendshape library.


### Motion transition easing

Timed lead and cast motion cues accept `blendSeconds` and an optional `blendCurve`. `smoothstep` remains the default for compatibility; `smootherstep` provides a quintic ease envelope with zero first and second derivatives at both ends, reducing visible acceleration changes as a cue enters or exits. Cue windows remain non-overlapping so actor pose selection stays deterministic. This is pose-envelope easing, not skeletal animation-clip retargeting or a true two-clip bone-space crossfade.


Soundscape dialogue ducking can be tuned with optional `ratio` (1–20), `attackMs` (1–1000), `releaseMs` (20–3000), and `thresholdDb` (-60 to -6 dB). Defaults preserve the existing 8:1, 18 ms attack, 420 ms release and -29 dB threshold response. These controls affect the music/ambience bed sidechain; SFX are not ducked by this setting.


Released props support per-interaction ground restitution (0–0.9, default 0.34) and friction (0–0.9, default 0.22). The Blender release simulation applies these values to bounce, horizontal energy loss and spin damping. This remains a deterministic simplified rigid-body approximation; it is not a general-purpose multi-body physics solver.


### Multi-path camera choreography in Studio

Studio scene editing supports selecting and editing any saved camera path, creating additional paths, deleting a selected path, and retaining the remaining paths when one is changed. Each path has its own time window and 2–12 position/focus/zoom waypoints; the scene supports up to 12 path cues. Existing shot-level camera cues remain available alongside path choreography. Path windows are validated against scene duration and renderer cue-overlap rules. This completes the Studio authoring surface for the supported camera choreography model; it does not add real-time viewport preview or imported camera-rig retargeting.


### Procedural cinematic rendering and motion effects

The Blender scene builds self-contained procedural surface detail: noise-driven tangent-space normal variation, layered bump relief, per-pixel roughness variation and a restrained Cycles ambient-occlusion contribution. Three-point area lights explicitly cast soft shadows. Color management uses AgX with bounded exposure and gamma controls. Motion blur is enabled with a bounded shutter interval. An optional mounted HDRI environment image is loaded from the renderer's `BLENDER_HDRI_PATH` setting; when no image is mounted the world uses the scene palette instead, so no external asset is downloaded.

Studio render-FX controls expose terrain deformation strength/scale, volumetric fog density, motion blur, exposure/gamma, and a deterministic four-corner spring-damper demonstration rig with independent wheel travel and chassis pitch/roll response. The terrain uses a procedural Clouds displacement texture and smoothing. The suspension rig uses bounded stiffness, damping, wheelbase, track width and travel values and integrates a repeatable road-input response per frame. Particle accents use deterministic ballistic trajectories with gravity and wind rather than only interpolated endpoint drift.

These effects are optional and bounded for CPU rendering. The suspension rig is a procedural demonstration vehicle, not a general vehicle dynamics, tire-contact, or multi-axle solver. Volumetrics can substantially increase Cycles render time. HDRI support requires an HDRI file to be mounted in the renderer and the environment variable to point to it; it is not downloaded automatically. The generated normal/roughness signals are procedural maps, not externally authored texture assets.


### HDRI, soft-shadow and cinematic grade controls

The Blender Studio render-FX panel can enable a renderer-mounted HDRI through `BLENDER_HDRI_PATH`, tune its world strength (0–5), and scale three-point area-light size for softer or harder shadows (0.25–3). HDRI files are not downloaded by the renderer. Color grading exposes AgX looks (Base, Medium Low, Medium High and High Contrast) alongside bounded exposure and gamma. These controls are carried in the render manifest and validated by the MCP schema before the Blender scene is built.


The Studio controls include motion-blur shutter, mounted-HDRI enable/strength, soft-shadow size, suspension stiffness/damping/wheelbase/track/travel, and AgX grade selection. The four-corner suspension computes independent spring-damper states per wheel, then derives chassis heave, pitch and roll from corner travel. It remains a demonstration vehicle model rather than a production tire/contact solver.


### Ambient occlusion and particle controls

Procedural materials expose bounded AO distance and strength in addition to the existing noise-driven normal and roughness networks. The Studio panel also controls deterministic particle count (4–100), speed (0.1–4) and wind (-2–2); particle trajectories remain seeded and use per-frame ballistic integration, with rain using stronger downward acceleration. This is a lightweight deterministic particle system, not Blender's general-purpose fluid or rigid-body solver.


### Cycles render quality

The Studio panel exposes CPU Cycles sample count (12–128), denoising, adaptive sampling and a bounded noise threshold (0.005–0.1). The renderer retains CPU execution for predictable self-hosted operation; adaptive sampling and denoising are enabled by default, while higher sample counts trade render time for lower noise.


### Procedural material detail controls

Studio can tune the procedural noise scale, tangent-space normal strength and roughness texture variation per render. The renderer clamps these values before building the material node graphs, preserving the self-contained procedural workflow without downloaded texture assets.


### Volumetric lighting controls

The volumetric atmosphere supports bounded density, forward/backward scattering anisotropy (-0.8 to 0.8) and emission strength (0–2). These settings are applied to Blender Principled Volume when the fog domain is enabled; emission defaults to zero to avoid washing out the scene.


The four-corner suspension demonstration now animates wheel rotation around each mounted axle and adds a subtle front-axle steering oscillation alongside independently integrated spring travel, chassis heave, pitch and roll. It remains a deterministic visual rig, not a vehicle tire-force/contact solver.


### Optional bitmap material maps

For assets mounted into the renderer container, Studio accepts an optional tangent-space normal image path, normal strength and bitmap roughness image path. Both images are loaded locally by Blender, interpreted as Non-Color data and applied to the Principled BSDF; absent or invalid local paths leave the procedural material graph active. The renderer does not download textures or fetch remote files.


### Blender local texture and HDRI assets

Optional tangent-space normal maps, roughness maps, and HDRI images are read only from paths under `BLENDER_ASSET_ROOTS`. The container defaults this allowlist to `/data`; mount/copy approved assets there and pass their absolute paths in the render settings. Multiple roots may be supplied as a platform path-separated environment value. Paths outside the allowlist, unsupported image formats, files over 64 MiB for textures or 128 MiB for HDRIs, missing files, and unreadable images fall back to procedural materials or the procedural world background with a warning. HDRI orientation can be adjusted with the bounded Studio rotation control. The renderer never downloads texture or HDRI files.


### Blender Cycles render quality

The Blender scene renderer uses bounded CPU Cycles path tracing (12–128 configurable samples), adaptive sampling, OpenImageDenoise when exposed by the installed Blender build, and albedo/normal denoising guides when supported. Bounce depth is capped for predictable CPU render cost. The adapter clears stale numbered frames before retries and verifies every expected PNG signature and exact output dimensions before handing the sequence to FFmpeg.


The Blender scene script requires Blender 3.0 or newer. It selects AgX color management when available and falls back to Filmic on earlier supported Blender builds, so the Debian-packaged runtime does not fail on an unavailable AgX transform.


Generated meshes without existing UV layers are smart-unwrapped independently before rendering, so mounted tangent-space normal and roughness maps have usable per-object UV coordinates. UV unwrap failures are isolated to the affected mesh and reported as warnings rather than aborting the entire scene.


### Per-window audio continuity diagnostics

The final media QA pass also runs a one-second-window RMS scan (asetnsamples + astats) so a loud music bed cannot conceal short quiet/dropout windows in the whole-file mean. The scan reports sample count, minimum and mean window RMS, and the count below the configurable threshold. It is diagnostic-only by default to preserve intentional pauses and quiet sound design. Set `MEDIA_QA_MAX_QUIET_AUDIO_WINDOWS` to an integer from 0–3600 on the renderer to enable a hard budget; optionally set `MEDIA_QA_MIN_WINDOW_RMS_DB` (-90 to -10 dBFS, default -55) to tune what counts as a quiet window. This gate is technical and cannot determine whether dialogue is intelligible or music is artistically balanced.


Per-window RMS diagnostics retain quiet-window timestamps and report the longest consecutive quiet run. Set `MEDIA_QA_MAX_CONSECUTIVE_QUIET_AUDIO_WINDOWS` (0–3600) to enable a hard gate for sustained dropouts; the total quiet-window budget remains independently configurable. This distinguishes isolated pauses from sustained low-level sections, but does not identify speech or assess intelligibility.


### Optional EBU R128 delivery gates

The QA pass reports integrated LUFS, loudness range and EBU true peak. Optional hard gates can be enabled per renderer deployment with `MEDIA_QA_MAX_TRUE_PEAK_DBFS` (bounded -9 to 0 dBFS), `MEDIA_QA_MIN_INTEGRATED_LUFS` and `MEDIA_QA_MAX_INTEGRATED_LUFS` (each bounded -40 to -5 LUFS). The integrated-loudness bounds must be ordered. These gates are disabled when unset so existing mixes and intentional creative loudness are not silently re-mastered or rejected.


The optional EBU parser treats integrated loudness, loudness range and true peak as independent measurements. A missing integrated-LUFS summary no longer suppresses an otherwise available true-peak measurement. Empty environment values are treated as unset rather than accidentally becoming numeric zero.


Reusable rig proportions now separate shoulder width from hip width. Cast hip pivots scale from the dedicated hipWidth profile value, avoiding the previous assumption that shoulder breadth and pelvis breadth are identical. All six built-in profiles provide bounded hip-width proportions; custom rig overrides use the same 0.65–1.4 validation as the other dimensions. Cast palm grip anchors also inherit the selected handScale ratio, keeping attached prop origins aligned with the resized palm and finger rig.


Prop-to-prop overlap relaxation runs up to eight deterministic Gauss-Seidel passes per frame and exits early when a pass makes no corrections. Held props remain fixed while unheld props are moved away from overlaps; this is a bounded overlap-relaxation approximation, not a general rigid-body solver.


Released Blender props now apply configured ground friction to both horizontal velocity axes during bounce and settling, while angular damping remains separately tuned. This prevents sideways depth-axis drift from surviving contact with the ground; the interaction remains a bounded deterministic approximation rather than a full rigid-body solver.


Blender hand cues accept optional `fingerSpread` from 0 to 1. Zero keeps the four fingers aligned at their MCP joints; one uses the default subtle fan, and intermediate values scale that fan. The same cue value is applied to lead and cast rigs and blends with the hand-cue envelope. Omitted values preserve the default pose.

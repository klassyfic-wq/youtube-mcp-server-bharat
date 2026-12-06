# Full AI Video Generation E2E Worklist

## Goal
Turn a user topic into a complete, multi-scene AI-generated video and verify the private MP4 end-to-end in the existing production Cloudflare Worker + GCP Cloud Run pipeline. No separate environment and no public YouTube upload.

## Workstreams

### 1. Topic-to-plan orchestration
- [ ] Verify topic brief, language, audience, duration, aspect ratio and tone inputs.
- [ ] Generate script and timed storyboard in one planning flow where possible.
- [ ] Validate narration coverage, scene durations, prompt quality and total runtime.
- [ ] Persist job state and artifact references; make retries idempotent.
- [ ] Return one clear next action / orchestration status to the caller.

### 2. Scene image generation
- [ ] Generate a distinct image for every planned scene.
- [ ] Enforce consistent characters, style, aspect ratio and scene continuity.
- [ ] Keep generated images free of accidental text/logos unless requested.
- [ ] Validate image signatures, dimensions, byte limits and artifact ownership.
- [ ] Record provider/model, cost estimate and per-scene failures.

### 3. Genuine AI motion for every scene
- [ ] Trace current Gemini Omni image-to-video path and FFmpeg fallback behavior.
- [x] Add strict mode for genuine image-to-video motion across every scene, capped at three scenes.
- [ ] Preserve scene identity, avoid morphing/flicker, and bound duration/resolution.
- [x] Preserve per-scene provider/model/interaction metadata in render results.
- [x] Strict mode fails closed if any scene lacks a confirmed provider-generated motion clip.
- [x] Bound each scene to a 12-minute provider wait budget; three scenes fit within the 60-minute Cloud Run Job timeout. No automatic retry is issued for ambiguous generation outcomes.

### 4. Voiceover and subtitles
- [ ] Generate narration in the requested language with a matching voice.
- [ ] Verify audio duration and intelligibility metadata.
- [ ] Generate SRT/VTT cues from narration and scene timings.
- [ ] Check subtitle timing, encoding, clipping and safe margins.
- [ ] Ensure audio/subtitle language and narration remain aligned.

### 5. Renderer integration
- [ ] Validate manifest schema and all scene asset references before dispatch.
- [ ] Compose scene clips with transitions, narration, music (if configured), and subtitles.
- [ ] Normalize FPS, resolution, aspect ratio, audio sample rate and loudness.
- [ ] Handle mixed scene durations/FPS and missing/failed assets safely.
- [ ] Persist job execution identity and reconcile Cloud Run job completion.
- [ ] Keep preview artifacts private and clean temporary assets after verification.

### 6. Automated tests
- [ ] Unit tests for planning schema, scene coverage and duration arithmetic.
- [ ] Unit tests for image artifact validation and scene-to-manifest mapping.
- [ ] Tests proving every scene uses the AI-motion provider when strict mode is enabled.
- [ ] Tests for timeout, provider errors, retries, cost caps and no silent fallback.
- [ ] Renderer tests for transitions, FPS normalization, audio and subtitles.
- [ ] Regression tests for existing Shorts and landscape workflows.

### 7. Production E2E
- [ ] Use one small synthetic topic and 3+ scenes in the existing production pipeline.
- [ ] Run all scenes through genuine AI motion; verify provider metadata per scene.
- [ ] Verify selected free provider first and paid fallback only when explicitly enabled and within configured per-request cap.
- [ ] Generate voiceover and synchronized subtitles.
- [ ] Render private MP4 and verify HTTP playback, ffprobe codec/resolution/FPS/duration/audio streams.
- [ ] Inspect preview visually for scene continuity, motion quality, text correctness and audio sync.
- [ ] Save a short-lived CI artifact/report; remove temporary GCP assets.
- [ ] Confirm no YouTube upload or publish action occurred.

### 8. Deployment and acceptance
- [ ] Run type-check, complete unit suite and CI.
- [ ] Review and fix all failures before merge.
- [ ] Merge only after CI passes.
- [ ] Deploy using existing production workflows.
- [ ] Re-run production E2E against the deployed commit.
- [ ] Report exact commit, workflow results, preview artifact, cost/provider summary and remaining limitations.

## Guardrails
- Production pipeline only; no separate environment.
- Free-first. Paid fallback remains disabled unless explicitly configured; enforce provider and request cost caps.
- Never publish or upload to YouTube without separate explicit approval.
- Never report AI motion success unless every scene's provider result confirms generated motion.
- Do not silently substitute FFmpeg pan/zoom for genuine AI motion in strict full-motion E2E.

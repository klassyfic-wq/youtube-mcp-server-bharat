# Klassyfic video production pipeline

This project uses an OpenMontage-inspired, checkpointed stage workflow without importing or copying OpenMontage source code (OpenMontage is AGPL-3.0). The stages are: brief and rights constraints → script/dialogue → scene plan and character specs → private assets → TTS speaker tracks → composition/render → audio/subtitle QA → private preview approval. Persist stage outputs with the render job manifest so a failed later stage does not silently redo completed work.

## Runtime responsibilities

- HyperFrames (Apache-2.0, pinned CLI 0.10.63 in the renderer image) is an optional composition runtime. Set manifest `renderRuntime: "hyperframes"` to compose already-rendered scene clips on a deterministic HTML timeline. Omit it or set `ffmpeg` to retain the existing FFmpeg join path. The renderer never silently changes runtimes.
- FFmpeg remains the media processing and delivery layer: scene audio preparation, mixing, subtitle burn-in, final MP4 encode and media probing. The external [FFmpeg Skill](https://github.com/kajisho5/ffmpeg-skill) is an agent-side MIT-licensed skill, not a Cloud Run service dependency; use its probe → plan → execute → verify discipline when an agent is editing supplied footage.
- Mithi v2 Flash is an optional self-hosted TTS candidate for Marathi (`mr`), Hindi (`hi`) and Indian English (`en`). Configure `MITHI_TTS_API_URL`, `MITHI_TTS_API_KEY` and optionally `MITHI_TTS_VOICE` on both renderer dispatcher and renderer Job. It takes precedence over the existing Parler service only when its URL is configured. No paid TTS fallback is introduced.
- OpenMontage contributes the agent-first stage/checkpoint and human approval pattern only. Its AGPL-3.0 application code is not vendored or linked into this project.

## Safe rollout

1. Build the renderer image and run unit/contract tests.
2. Deploy the Mithi service privately; keep Parler configured until Mithi passes Marathi 5-, 100- and 500-character speed and listening checks.
3. Configure Mithi on renderer service and Job only after the benchmark is acceptable.
4. Use `renderRuntime: "hyperframes"` on a private test manifest. Existing manifests continue using FFmpeg.
5. Verify duration, 1080p dimensions, audio sync, Marathi captions and private preview access. Never publish a test render publicly.

## Mithi model caveats

The upstream model card lists 11 languages, 10 voices, 24 kHz mono output and Apache-2.0 licensing. It also notes flatter intonation, faster-than-natural Marathi delivery, occasional rare-word mispronunciation and no published MOS evaluation. The 199 MB model size does not guarantee low CPU latency; benchmark the actual Cloud Run image before production cutover.

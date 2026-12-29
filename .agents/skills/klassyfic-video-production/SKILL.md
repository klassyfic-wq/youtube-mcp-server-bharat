# Klassyfic video production

Use this skill when planning or rendering a Klassyfic animated video or Shorts preview.

## Required stage order

1. **Brief** — establish language, aspect ratio, duration, audience, rights constraints and private-preview-only requirement.
2. **Script** — prepare narration and speaker dialogue; preserve the user's language and spelling.
3. **Scene plan** — create sequential scene timing, visual themes, character specifications, actions and expressions. Keep speaker identity stable across scenes.
4. **Voice** — synthesize private speaker tracks with Mithi v2 Flash when configured. Supported language codes are Marathi `mr`, Hindi `hi`, and English `en`; choose a supported Mithi voice. If Mithi is not configured, use only an explicitly configured existing self-hosted provider. Never silently use a paid provider.
5. **Compose** — choose `renderRuntime: "hyperframes"` for HTML timeline composition, or `renderRuntime: "ffmpeg"` for the existing FFmpeg join path. Never silently swap runtimes.
6. **Finish** — use FFmpeg for audio mixing, subtitles, encoding and media probing. Preserve the original assets and keep previews private.
7. **Review** — verify audio/video duration, language captions, sync, aspect ratio, dimensions and file readability. Stop on rights or quality blockers; do not upload publicly.

## 3D cinematic routing

When the brief needs true 3D character acting, facial micro-expression, detailed hands, prop contact, cinematic lighting or physical effects, load the project skill at .agents/skills/klassyfic-3d-animation-production/SKILL.md and follow docs/cinematic-3d-production-roadmap.md. Do not describe the current SVG character renderer as 3D. Blender mode remains unavailable until its runtime and render adapter are integrated and validated.

## Checkpoints

Record the completed stage outputs in the render manifest/job record. If a stage fails, resume from the last valid checkpoint rather than regenerating already-approved assets. Require human approval before any public publishing action.

## External references

- HyperFrames CLI: https://github.com/heygen-com/hyperframes
- OpenMontage architecture pattern: https://github.com/OpenMontageInc/OpenMontage (AGPL-3.0; reference architecture only, do not copy source into this repository)
- FFmpeg Skill: https://github.com/kajisho5/ffmpeg-skill (MIT; agent-side editing guidance)
- Mithi v2 Flash: https://huggingface.co/Oomni/mithi-v2-flash (Apache-2.0; benchmark quality and CPU speed before production)

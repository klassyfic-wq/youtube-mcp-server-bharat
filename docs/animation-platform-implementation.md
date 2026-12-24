# Animation Platform Implementation Notes

This document records the code paths added to the instruction-driven Studio branch and the remaining integration requirements. It deliberately distinguishes code implementation from production validation.

## Implemented in this branch

### Research
- Topic research now queries Wikipedia, Wikidata entity search, and Wikimedia Commons media metadata in parallel.
- Results are normalized into source type, title, URL, and excerpt/license summary and passed to the storyboard planner.
- Commons search results are research leads only. The system does not automatically reuse media assets or treat a search result as cleared for commercial use.
- An optional Brave Search API adapter can add broader web results when BRAVE_SEARCH_API_KEY is configured. It is disabled by default; the operator must verify the provider plan/quota before enabling it. Wikimedia APIs remain the free public-source fallback.

### Reference-guided character specification
- Reference images are passed to the configured vision-capable planning endpoint.
- Character appearance schema includes head shape, hair, ears/tail, accessories, eye color, body shape, palette, and proportions.
- Planner can return editable vector parts (ellipse/circle/rect/safe SVG path), z-order, parent pivots, motion channels and expression-specific visibility. The renderer uses a generic vector rig when parts are supplied and the procedural archetype renderer as a fallback.
- Reference images are saved privately with the user's character record.
- This is structured stylized reconstruction into the supported vector rig, not pixel-accurate segmentation, arbitrary pose reconstruction, or automatic 3D mesh generation.

### Multi-character scenes
- Story planning can return a recurring cast of up to four characters and scene-specific cast actions, expressions, positions, gaze targets, dialogue notes, and interaction choreography.
- Renderer supports one to four characters in one scene, including a single speaking character with synchronized mouth cues.
- Square and portrait character compositions use a compact vertical stage layout so the cast remains inside the output frame; landscape keeps the horizontal stage layout.
- Supported interaction cues: approach, wave-to, point-to, react-to, and handoff-style pointing.
- Character gaze can target another cast member.
- Existing procedural SVG rig actions include idle, wave, talk, walk, run, jump, dance, and point.
- Scene duration remains limited to 30 seconds for procedural character scenes.

### Character library
- Generated characters are saved automatically to a private owner-scoped library.
- New projects can pass a savedCharacterId returned by list_animation_characters; the orchestrator reloads the saved specification and preserves its ID, palette, appearance and editable vector parts across scenes.
- MCP tools: save, list, get, delete animation character.
- Character records are versioned and include source URLs, license notes, source metadata, and optional private reference-image file.
- Files are stored below the renderer's persistent data directory under a SHA-256 owner directory. Production persistence depends on the configured shared durable /data volume.
- Renderer APIs are protected by the shared renderer bearer secret and are intended to be called by the authenticated Worker only.

### Local voice and lip sync
- Docker image installs Piper TTS 1.9.2 (GPL-3.0-or-later runtime). Include its license notices when distributing the image.
- The adapter can also call a self-hosted VEXYL-TTS / Indic Parler service through INDIC_TTS_API_URL and optional INDIC_TTS_API_KEY. It supports Marathi (mr-IN), Hindi (hi-IN), and Indian English (en-IN) in this integration, returning WAV audio; the service is self-hosted and has no per-request API fee.
- synthesize_video_scene_voice writes locally generated narration or character-specific dialogue into private scene artifacts. The first Studio render uses instrumental audio; when speech is requested, Claude should synthesize scene narration or per-character dialogue, mix multiple speakers, align mouth cues, and call revise_video_scene so the private MP4 is rendered with the speech track. For cast members, it stores separate speaker audio with per-speaker start offsets.
- mix_video_scene_dialogue mixes up to four character voice tracks into one scene soundtrack with FFmpeg. Each character can supply a natural-language voice description and style. align_video_scene_lipsync can generate mouth cues separately for each character and maps them to viseme layers.
- Voice-model files are not bundled. Configure PIPER_VOICE_MODEL with an absolute model path and review that voice's own MODEL_CARD/license.
- The model filename is checked against the requested language to avoid silently using a mismatched voice.
- Standard Piper voice catalogue does not list a standard Marathi voice. For Marathi, configure the self-hosted Indic Parler adapter. The model is Apache-2.0, but Hugging Face requires accepting its access conditions before downloading weights. The VEXYL wrapper is Apache-2.0; it needs about 6 GB disk and roughly 4–6 GB RAM for CPU inference, so Cloud Run resource cost and cold starts must be budgeted.
- Rhubarb adapter converts MP3 to WAV and supports language-aware recognizer selection: PocketSphinx for English and phonetic recognition for non-English.
- Docker image now downloads the pinned Rhubarb Lip Sync 1.14.0 Linux release and configures RHUBARB_BIN. The MIT license notice is included in docs/licenses/RHUBARB-LICENSE.md; preserve upstream third-party notices from the release archive.
- Lip-sync cues can be assigned to a selected character and mapped to mouth shapes A-H/X during multi-character frame rendering. Phonetic recognition is language-independent but less precise than English word recognition.
- Indic Parler speech now has a non-blocking submit/status MCP workflow. The submit call returns the upstream batch ID immediately; status polling retrieves the finished WAV and attaches it to the private scene manifest, avoiding a single long Cloudflare request and reducing the risk of HTTP 524.
- Cast members accept nested character specifications and compatibility aliases, timed action/expression cues, dialogue offsets, and gaze targets. Procedural characters include subtle idle breathing/gaze motion and articulated finger marks in the fallback rig.

### Project revision workflow
- revise_video_scene applies a targeted scene patch and queues a private re-render. It also issues short-lived authenticated audio grants for locally synthesized scene audio so narration and multi-speaker mixes remain attached during revisions.
- list_video_revisions and get_video_revision expose immutable revision records.
- Revision manifests are kept in user-scoped KV with the current 30-day project TTL.
- Revisions preserve the current character and scene specs unless explicitly changed.
- Publishing remains separate and is not invoked by the animation workflow.

## Configuration required before production use

- BRAVE_SEARCH_API_KEY (optional): enables broader web search. Leave unset to avoid external search-provider charges; confirm any plan/quota before enabling.
- AI_FREE_API_URL, AI_FREE_API_KEY, and AI_FREE_MODEL: OpenAI-compatible planning endpoint. Reference-image mode needs image_url/vision support. Confirm the endpoint's real pricing independently; paid fallback is blocked but an API-compatible URL does not prove free pricing.
- RENDERER_API_URL and RENDERER_API_KEY: authenticated renderer service.
- INDIC_TTS_API_URL (preferred for Marathi/Indian languages): private self-hosted VEXYL-TTS base URL; set INDIC_TTS_API_KEY on both the VEXYL service and renderer.
- PIPER_VOICE_MODEL: fallback absolute path to an installed Piper ONNX voice model; the paired .onnx.json config must be beside it.
- RHUBARB_BIN: configured in the Docker image as /usr/local/bin/rhubarb (Rhubarb Lip Sync 1.14.0).
- /data: durable shared storage for renderer jobs, character records, and private reference images.
- Voice and asset model licenses must be reviewed individually. Piper engine license does not automatically license a voice model.

## Remaining work before claiming complete production-grade animation

1. Keep the Rhubarb v1.14.0 Linux release URL and SHA-256 pin synchronized if the upstream release asset changes; the Docker build now verifies the archive before extraction.
2. Provision the self-hosted Indic Parler/VEXYL TTS service, accept the model access conditions, configure its API key on both services, and validate CPU/RAM/cold-start budgets. Piper remains the lightweight fallback for languages with compatible voice models.
3. Add distinct per-character voice identities/voice profiles and richer prosody; the current mixer supports separate timed speaker tracks but voice selection is currently style-based per TTS call.
4. Improve arbitrary reference-image reconstruction with layered segmentation and multi-view consistency; current output remains stylized vector approximation.
5. Continue expanding character-specific rig profiles, contact-aware prop interaction, and advanced facial acting; current hand details and micro-motion are procedural approximations, not a full 3D rig.
6. Add a true Blender 3D rig/render path. Current production renderer remains 2D SVG frame generation plus FFmpeg.
7. Add a general web-search provider adapter for broader source coverage beyond Wikipedia/Wikidata/Commons.
8. Verify persistent /data mount permissions and capacity in the deployed Cloud Run configuration.
9. Run the single consolidated CI and private production E2E only after the implementation/configuration work is finished. Do not publish to YouTube.

## Validation policy

No staged tests are required while these implementation changes are being assembled. The final acceptance pass should validate the full Claude -> MCP -> research -> character library -> multi-character scene -> local voice -> lip sync -> private MP4 -> targeted revision loop in one controlled run. It must not call paid image/video/TTS providers or publish to YouTube.

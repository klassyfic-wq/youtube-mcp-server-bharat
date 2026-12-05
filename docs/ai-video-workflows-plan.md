# AI Video Workflows — Free-First Implementation Plan

## Product goals

Build two independent MCP workflows for Claude in the existing production architecture.

1. **Creative Commons discovery to Shorts preview**
   - Search public YouTube videos with the Creative Commons metadata filter.
   - Rank and shortlist candidates; return source URL, channel, duration, views, licence metadata, and attribution requirements.
   - Obtain a timestamped transcript and source media only through an authorized path.
   - Analyze the transcript for self-contained highlights and select candidate time ranges.
   - Require rights evidence, third-party audio/visual clearance, and human review before source-media processing.
   - Render a private 9:16 preview with attribution and subtitles. Never publish automatically.

2. **Topic to short motion video**
   - Accept a topic and produce a short script/storyboard.
   - Generate scene visuals, Marathi narration, subtitles, and actual image-to-video motion.
   - Render and return a private preview. Never publish automatically.
   - Preserve an explicit static/FFmpeg fallback, but label it honestly as fallback rather than AI motion.

## Free-first provider policy

- Prefer local/open-source processing and provider free tiers where available.
- Use free-tier text models for script writing and transcript analysis when quotas permit.
- For transcript extraction, prefer local Whisper/faster-whisper on an authorized source file; use a paid speech API only as a configured fallback.
- Do not bypass YouTube download restrictions. YouTube caption listing may be available for public servable tracks, but caption download requires permission to edit that video's captions. A CC metadata label does not itself provide YouTube API caption-download permission.
- AI video generation providers may be paid-only. Keep a provider adapter and use a low-cost paid fallback only when explicitly configured, with per-job duration/scene caps and a hard spend ceiling. If the ceiling is absent or exceeded, fail closed or use the clearly labeled non-AI fallback.
- Do not silently switch from a free provider to a paid provider.

### Implemented provider adapter (PR #60)

- `generate_video_script`, `plan_video_scenes`, and `analyze_transcript_for_shorts` share `src/ai-provider.ts`.
- Configure the free-tier OpenAI-compatible endpoint with `AI_FREE_API_URL`, `AI_FREE_API_KEY`, and `AI_FREE_MODEL`.
- Paid fallback remains off unless `AI_PAID_FALLBACK_ENABLED=true`; it also requires `AI_PAID_API_URL`, `AI_PAID_API_KEY`, `AI_PAID_MODEL`, `AI_PAID_INPUT_USD_PER_1M`, `AI_PAID_OUTPUT_USD_PER_1M`, and `AI_PAID_MAX_REQUEST_USD`.
- The adapter estimates a conservative upper bound from UTF-8 input bytes plus the full configured output-token allowance. It blocks a paid call if pricing metadata is missing or the request exceeds the hard USD cap.
- Tool responses identify the selected tier/model and estimated maximum request cost. This does not enable any provider credentials or paid usage by itself.

## Security and rights constraints

- Never download YouTube media through unofficial scraping/downloading paths.
- Accept source media only from a user-provided file or a verified/allowlisted direct source URL whose licence/permission permits processing.
- Treat licence metadata as discovery information, not independent legal clearance.
- Require explicit rights attestations and human review before rendering source-media Shorts.
- Keep previews private; no YouTube upload/publish action in either workflow.

## Implementation milestones

1. Add a single orchestrator MCP tool for each workflow so Claude can run discovery/analysis/render steps without manually wiring every tool.
2. Add authorized-source transcript extraction (local Whisper first; optional paid speech-to-text fallback).
3. Connect transcript analysis to rights checks and authorized Shorts rendering, preserving the current rights gate.
4. Add topic-to-storyboard orchestration and a provider adapter for image generation and image-to-video motion.
5. Add free-first provider selection, paid fallback opt-in, usage caps, timeouts, and explicit cost metadata in job status.
6. Add mocked unit/integration tests, then production E2E using synthetic/authorized fixtures only. No public YouTube media is fetched for tests.

## Acceptance criteria

- Claude can invoke each workflow with one high-level MCP tool and receive a private preview URL/status.
- The Shorts workflow cannot render without an authorized source and completed rights gate.
- The topic workflow distinguishes genuine AI motion from still-image/FFmpeg fallback in its result.
- Free provider paths are attempted first; paid calls are never implicit and are bounded.
- Tests prove no automatic publishing and no unauthorized YouTube media download.

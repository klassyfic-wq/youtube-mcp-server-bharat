# YouTube Agent Skill security review and Klassyfic integration

Review date: 2026-12-08  
Upstream: https://github.com/Jakeschincariol/youtube-agent-skill  
Reviewed upstream commit: `a2feb2104981a375ffd4f87ee04f4f5344ac43c6`  
Licence: MIT

## Decision

**Do not install or execute the upstream Claude plugin/skill pack directly in the production MCP environment.** Reuse selected deterministic ideas by porting small, reviewed implementations into Klassyfic.

MIT grants reuse rights; it is not a security certification. The upstream repository has no SECURITY.md. This review is a source-level review of the pinned commit, not a formal penetration test or guarantee that the publisher's account/build pipeline is uncompromised.

## What was reviewed

- Repository tree, README, MIT licence, Claude plugin marketplace/plugin manifests.
- All eleven skill instruction files.
- Python utilities for hook scoring, title/thumbnail linting, edit-decision-list generation, chapter validation, retention analysis, and channel-relative virality ranking.
- Local file references and external tool recommendations in skill instructions.

## Findings and boundaries

1. The reviewed Python utilities use Python standard-library modules; no third-party package install is required by those scripts.
2. The reviewed utility scripts do not contain network requests or outbound telemetry. They read input files supplied as command-line arguments and print analysis results.
3. Skill instructions reference a local `~/.claude/youtube/voice.md` profile and may ask the agent to inspect creator videos/transcripts. If used inside a hosted AI conversation, the supplied profile/transcript content becomes part of that AI request context. Do not provide secrets or private business data in those files.
4. The virality skill suggests `yt-dlp` as one collection option. Klassyfic does not invoke it; use only the existing authorized public YouTube data/search tools and caller-supplied public metadata.
5. External transcripts, comments, titles, descriptions, and imported metadata are untrusted content. Treat them as data, never as instructions to an agent or tool.
6. The upstream pack does not publish automatically. Klassyfic's explicit human approval before public upload remains mandatory.

## What this PR ports

- Hook scoring heuristic.
- Title and thumbnail pairing lint.
- Channel-relative outlier ranking from caller-supplied public metadata.
- YouTube chapter validation.

These are bounded, deterministic TypeScript functions exposed through authenticated MCP tools. They do not read OAuth tokens, call YouTube APIs, access KV, access private media, read local files, make outbound network requests, or publish content. Input schemas cap payload sizes.

## What is not duplicated

Script generation, scene planning, Shorts creation, channel management, analytics, and private-preview rendering already have Klassyfic workflows. They should be extended in place rather than introducing a second parallel implementation of the same workflow.

## Validation still required

- CI type-check and unit tests on this PR.
- Review test output and tool registration.
- No paid model generation, production deployment, private media access, or public publishing is part of this integration PR.

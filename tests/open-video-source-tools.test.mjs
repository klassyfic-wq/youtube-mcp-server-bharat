import test from "node:test";
import assert from "node:assert/strict";
import { registerOpenVideoSourceTools } from "../src/open-video-source-tools.ts";
import { registerYoutubeShortsRightsTools } from "../src/youtube-shorts-rights-tools.ts";
import { registerVideoRendererTools, handleShortsPreviewRequest } from "../src/youtube-video-renderer-tools.ts";
import { registerYoutubeShortsDiscoveryTools } from "../src/youtube-shorts-discovery-tools.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}
const item = {
  metadata: {
    identifier: "sample-open-video",
    mediatype: "movies",
    title: "Sample Nursery Rhyme",
    creator: "Open Video Creator",
    licenseurl: "http://creativecommons.org/licenses/by/4.0/",
    rights: "Creative Commons Attribution 4.0",
    date: "2024",
  },
  d1: "ia800123.us.archive.org",
  dir: "/12/items/sample-open-video",
  files: [
    { name: "sample.mp4", format: "MPEG4", size: "1200000", source: "original", md5: "abc123" },
    { name: "private.mp4", format: "MPEG4", size: "1000", source: "original", private: "true" },
    { name: "huge.mp4", format: "MPEG4", size: String(501 * 1024 * 1024), source: "original" },
    { name: "poster.jpg", format: "JPEG", size: "1000", source: "original" },
  ],
};

test("search returns only current, accepted CC movie metadata with bounded public video files", async () => {
  const server = fakeServer();
  registerOpenVideoSourceTools(server);
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.pathname === "/advancedsearch.php") {
      if (url.searchParams.get("q").includes("by/4.0")) {
        return Response.json({ response: { docs: [{ identifier: "sample-open-video" }] } });
      }
      return Response.json({ response: { docs: [] } });
    }
    if (url.pathname === "/metadata/sample-open-video") return Response.json(item);
    throw new Error("Unexpected URL " + url);
  };
  try {
    const response = await server.handlers.get("search_openly_licensed_video_sources")({ topic: "nursery rhyme", maxResults: 5 });
    const data = JSON.parse(response.content[0].text);
    assert.equal(data.resultCount, 1);
    assert.equal(data.videos[0].license, "CC BY 4.0");
    assert.equal(data.videos[0].files.length, 1);
    assert.equal(data.videos[0].files[0].name, "sample.mp4");
    assert.equal(data.videos[0].rightsStatus, "metadata_verified_human_review_required");
    assert.match(data.note, /No media was downloaded/);
    assert.equal(requests.length, 4);
    assert.ok(requests[0].searchParams.getAll("fl[]").includes("identifier"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("resolve revalidates exact license and returns direct HTTPS source URL without downloading media", async () => {
  const server = fakeServer();
  registerOpenVideoSourceTools(server);
  const originalFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async input => {
    requestCount++;
    assert.equal(String(input), "https://archive.org/metadata/sample-open-video");
    return Response.json(item);
  };
  try {
    const response = await server.handlers.get("resolve_open_video_source")({ identifier: "sample-open-video", fileName: "sample.mp4" });
    const data = JSON.parse(response.content[0].text);
    assert.equal(data.license, "CC BY 4.0");
    assert.equal(data.sourceVideoUrl, "https://ia800123.us.archive.org/12/items/sample-open-video/sample.mp4");
    assert.match(data.attributionTemplate, /Open Video Creator/);
    assert.equal(data.rightsStatus, "metadata_verified_human_review_required");
    assert.equal(requestCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects non-commercial, no-derivatives, private, oversized and non-video source files", async () => {
  const server = fakeServer();
  registerOpenVideoSourceTools(server);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    ...item,
    metadata: { ...item.metadata, licenseurl: "https://creativecommons.org/licenses/by-nc-nd/4.0/" },
  });
  try {
    const response = await server.handlers.get("resolve_open_video_source")({ identifier: "sample-open-video", fileName: "sample.mp4" });
    assert.equal(response.isError, true);
    assert.match(response.content[0].text, /accepted reusable license/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects unsafe identifiers and file traversal", async () => {
  const server = fakeServer();
  registerOpenVideoSourceTools(server);
  const badId = await server.handlers.get("resolve_open_video_source")({ identifier: "../private", fileName: "sample.mp4" });
  assert.equal(badId.isError, true);
  const badFile = await server.handlers.get("resolve_open_video_source")({ identifier: "sample-open-video", fileName: "../secret.mp4" });
  assert.equal(badFile.isError, true);
});


test("discovery -> exact license revalidation -> human rights gate is fail-closed before Shorts rendering", async () => {
  const server = fakeServer();
  registerOpenVideoSourceTools(server);
  registerYoutubeShortsRightsTools(server);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname === "/advancedsearch.php") {
      return Response.json({ response: { docs: url.searchParams.get("q").includes("by/4.0") ? [{ identifier: "sample-open-video" }] : [] } });
    }
    if (url.pathname === "/metadata/sample-open-video") return Response.json(item);
    throw new Error("Unexpected URL " + url);
  };
  try {
    const found = await server.handlers.get("search_openly_licensed_video_sources")({ topic: "nursery rhyme", maxResults: 3 });
    const candidate = JSON.parse(found.content[0].text).videos[0];
    assert.equal(candidate.rightsStatus, "metadata_verified_human_review_required");

    const resolved = await server.handlers.get("resolve_open_video_source")({ identifier: candidate.identifier, fileName: candidate.files[0].name });
    const source = JSON.parse(resolved.content[0].text);
    assert.equal(source.license, "CC BY 4.0");
    assert.equal(source.rightsStatus, "metadata_verified_human_review_required");

    const blocked = await server.handlers.get("evaluate_short_source_rights")({
      sourceId: source.identifier, sourceProvider: "internetArchive", licenseMetadata: "creativeCommon",
      creatorPermissionConfirmed: false, thirdPartyAudioCleared: false, thirdPartyVisualsCleared: false,
      attributionPlan: source.attributionTemplate, authorizedSourceFileProvided: false, humanReviewConfirmed: false,
    });
    const blockedResult = JSON.parse(blocked.content[0].text);
    assert.equal(blockedResult.mayProceedToShortsPreview, false);
    assert.ok(blockedResult.blockers.length >= 3);

    const approved = await server.handlers.get("evaluate_short_source_rights")({
      sourceId: source.identifier, sourceProvider: "internetArchive", licenseMetadata: "creativeCommon",
      licensedContent: null, contentOwnerClaimDisposition: "not_reported",
      creatorPermissionConfirmed: false, thirdPartyAudioCleared: true, thirdPartyVisualsCleared: true,
      attributionPlan: source.attributionTemplate, authorizedSourceFileProvided: true, humanReviewConfirmed: true,
    });
    const approvedResult = JSON.parse(approved.content[0].text);
    assert.equal(approvedResult.decision, "approved_for_preview");
    assert.equal(approvedResult.mayProceedToShortsPreview, true);
    assert.match(approvedResult.verification, /not independently verified/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("CC discovery -> revalidation -> human approval -> private Shorts preview playback integration", async () => {
  const sourceServer = fakeServer();
  registerOpenVideoSourceTools(sourceServer);
  registerYoutubeShortsRightsTools(sourceServer);
  registerYoutubeShortsDiscoveryTools(sourceServer, {
    AI_FREE_API_URL: "https://ai.example.test/v1/chat/completions",
    AI_FREE_API_KEY: "free-ai-key",
    AI_FREE_MODEL: "free-model",
  });
  const kvValues = new Map();
  const kv = { async get(key) { return kvValues.get(key) ?? null; }, async put(key, value) { kvValues.set(key, value); } };
  const rendererServer = fakeServer();
  const userId = "cc-review-user";
  const env = { OAUTH_KV: kv, MEDIA_BASE_URL: "https://worker.example.test", RENDERER_API_URL: "https://renderer.example.test", RENDERER_API_KEY: "renderer-secret" };
  registerVideoRendererTools(rendererServer, { userId }, env);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === "ai.example.test") {
      return Response.json({ choices: [{ message: { content: JSON.stringify({ clips: [{ startSeconds: 3, endSeconds: 18, hook: "A useful moment", title: "Best moment", reason: "A complete and engaging segment" }] }) } }] });
    }
    if (url.pathname === "/advancedsearch.php") {
      return Response.json({ response: { docs: url.searchParams.get("q").includes("by/4.0") ? [{ identifier: "sample-open-video" }] : [] } });
    }
    if (url.pathname === "/metadata/sample-open-video") return Response.json(item);
    if (url.pathname === "/v1/shorts/preview") {
      const request = JSON.parse(init.body);
      assert.equal(request.sourceVideoUrl, "https://ia800123.us.archive.org/12/items/sample-open-video/sample.mp4");
      assert.equal(request.startSeconds, 3);
      assert.equal(request.endSeconds, 18);
      return Response.json({ previewId: "0a7e8d3f-3a12-4b7d-8f41-5e4a2d9c0b11", status: "preview_ready", durationSeconds: 15, byteLength: 2048, aspectRatio: "9:16", published: false });
    }
    if (url.pathname === "/shorts-preview/0a7e8d3f-3a12-4b7d-8f41-5e4a2d9c0b11") {
      return new Response(new Uint8Array([0,0,0,1]), { status: 200, headers: { "content-type": "video/mp4" } });
    }
    throw new Error("Unexpected URL " + url);
  };
  try {
    const discovered = await sourceServer.handlers.get("search_openly_licensed_video_sources")({ topic: "nursery rhyme", maxResults: 3 });
    const candidate = JSON.parse(discovered.content[0].text).videos[0];
    const analyzed = await sourceServer.handlers.get("analyze_transcript_for_shorts")({
      videoTitle: candidate.title,
      videoDurationSeconds: 30,
      transcript: "[00:00:03] The first interesting idea is explained with a clear example.\\n[00:00:10] A second detail adds useful context.\\n[00:00:18] The speaker gives a concise conclusion. " + "This supporting transcript text gives the analyzer enough context. ".repeat(2),
    });
    const clip = JSON.parse(analyzed.content[0].text).clips[0];
    assert.equal(clip.startSeconds, 3);
    assert.equal(clip.endSeconds, 18);
    const resolved = await sourceServer.handlers.get("resolve_open_video_source")({ identifier: candidate.identifier, fileName: candidate.files[0].name });
    const source = JSON.parse(resolved.content[0].text);
    const rights = await sourceServer.handlers.get("evaluate_short_source_rights")({
      sourceId: source.identifier, sourceProvider: "internetArchive", licenseMetadata: "creativeCommon",
      licensedContent: null, contentOwnerClaimDisposition: "not_reported",
      creatorPermissionConfirmed: false, thirdPartyAudioCleared: true, thirdPartyVisualsCleared: true,
      attributionPlan: source.attributionTemplate, authorizedSourceFileProvided: true, humanReviewConfirmed: true,
    });
    const assessment = JSON.parse(rights.content[0].text);
    assert.equal(assessment.mayProceedToShortsPreview, true);

    const rendered = await rendererServer.handlers.get("render_authorized_shorts_preview")({
      sourceVideoUrl: source.sourceVideoUrl, startSeconds: clip.startSeconds, endSeconds: clip.endSeconds,
      subtitlesSrt: "1\\n00:00:00,000 --> 00:00:15,000\\nSample captions\\n",
      licenseMetadata: "creativeCommon", licensedContent: null, contentOwnerClaimDisposition: "not_reported", creatorPermissionConfirmed: false,
      thirdPartyAudioCleared: true, thirdPartyVisualsCleared: true,
      attributionPlan: source.attributionTemplate, authorizedSourceFileProvided: true, humanReviewConfirmed: true,
    });
    const preview = JSON.parse(rendered.content[0].text);
    assert.equal(preview.status, "preview_ready");
    assert.equal(preview.aspectRatio, "9:16");
    assert.match(preview.rightsReview, /not independently verified/);
    const playback = await handleShortsPreviewRequest(new Request(preview.previewUrl), env);
    assert.equal(playback.status, 200);
    assert.equal(playback.headers.get("content-type"), "video/mp4");
    assert.match(playback.headers.get("cache-control"), /private, no-store/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

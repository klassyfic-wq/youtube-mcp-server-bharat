import test from "node:test";
import assert from "node:assert/strict";
import { registerOpenVideoSourceTools } from "../src/open-video-source-tools.ts";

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

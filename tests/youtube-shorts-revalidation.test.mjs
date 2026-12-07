import test from "node:test";
import assert from "node:assert/strict";
import { registerYoutubeShortsDiscoveryTools } from "../src/youtube-shorts-discovery-tools.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}

test("standalone CC revalidation verifies current public and Creative Commons metadata without transcript", async () => {
  const server = fakeServer();
  registerYoutubeShortsDiscoveryTools(server, { YOUTUBE_API_KEY: "test-key" });
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async url => {
    request = new URL(url);
    return Response.json({ items: [{
      id: "Y-xUJgCmQKI",
      snippet: { title: "Telugu Rhymes", channelTitle: "Bommarillu" },
      contentDetails: { duration: "PT1M48S" },
      status: { privacyStatus: "public", license: "creativeCommon", embeddable: true },
    }] });
  };
  try {
    const response = await server.handlers.get("revalidate_creative_commons_video")({ videoId: "Y-xUJgCmQKI" });
    const data = JSON.parse(response.content[0].text);
    assert.equal(request.searchParams.get("part"), "snippet,contentDetails,status");
    assert.equal(data.verified, true);
    assert.equal(data.public, true);
    assert.equal(data.licenseMetadata, "creativeCommon");
    assert.equal(data.durationSeconds, 108);
    assert.equal(data.decision, "metadata_verified_continue_to_rights_review");
    assert.equal(data.rightsStatus, "not_assessed");
    assert.match(data.note, /No transcript or captions were fetched/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("standalone CC revalidation fails closed for non-public or non-CC videos", async () => {
  const server = fakeServer();
  registerYoutubeShortsDiscoveryTools(server, { YOUTUBE_API_KEY: "test-key" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ items: [{
    id: "Y-xUJgCmQKI",
    snippet: { title: "Restricted video" },
    contentDetails: { duration: "PT1M48S" },
    status: { privacyStatus: "public", license: "youtube" },
  }] });
  try {
    const response = await server.handlers.get("revalidate_creative_commons_video")({ videoId: "Y-xUJgCmQKI" });
    const data = JSON.parse(response.content[0].text);
    assert.equal(data.verified, false);
    assert.equal(data.decision, "reject");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("standalone CC revalidation requires API key and does not call network", async () => {
  const server = fakeServer();
  registerYoutubeShortsDiscoveryTools(server, {});
  const response = await server.handlers.get("revalidate_creative_commons_video")({ videoId: "Y-xUJgCmQKI" });
  assert.equal(response.isError, true);
  assert.match(response.content[0].text, /YOUTUBE_API_KEY/);
});


test("search prioritizes candidates by transparent risk signals without calling any candidate cleared", async () => {
  const server = fakeServer();
  registerYoutubeShortsDiscoveryTools(server, { YOUTUBE_API_KEY: "test-key" });
  const originalFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async url => {
    const request = new URL(url);
    requestCount++;
    if (request.pathname.endsWith("/search")) {
      return Response.json({ items: [
        { id: { videoId: "Xa-Pcq1BECc" }, snippet: { title: "Scenic landscape short film", channelTitle: "Independent Studio" } },
        { id: { videoId: "Y-xUJgCmQKI" }, snippet: { title: "Marvel Avengers official song", channelTitle: "Fan Channel" } },
        { id: { videoId: "rVmzDd-T2lE" }, snippet: { title: "Kids music song", channelTitle: "Koo Koo" } },
      ] });
    }
    return Response.json({ items: [
      { id: "Xa-Pcq1BECc", snippet: { title: "Scenic landscape short film", channelTitle: "Independent Studio", description: "" }, contentDetails: { duration: "PT1M" }, status: { privacyStatus: "public", license: "creativeCommon" } },
      { id: "Y-xUJgCmQKI", snippet: { title: "Marvel Avengers official song", channelTitle: "Fan Channel", description: "" }, contentDetails: { duration: "PT1M", licensedContent: true }, status: { privacyStatus: "public", license: "creativeCommon" } },
      { id: "rVmzDd-T2lE", snippet: { title: "Kids music song", channelTitle: "Koo Koo", description: "" }, contentDetails: { duration: "PT1M", licensedContent: false }, status: { privacyStatus: "public", license: "creativeCommon" } },
    ] });
  };
  try {
    const response = await server.handlers.get("search_public_youtube_videos")({
      topic: "kids animation",
      maxResults: 10,
      license: "creativeCommon",
    });
    const data = JSON.parse(response.content[0].text);
    assert.equal(requestCount, 2);
    assert.equal(data.videos[0].reviewGroup, "lower_risk_to_review_first");
    assert.equal(data.videos[1].reviewGroup, "high_risk");
    assert.ok(data.videos[1].riskSignals.includes("youtube_content_owner_claim_signal"));
    assert.equal(data.videos[2].reviewGroup, "human_review");
    assert.deepEqual(data.reviewGroups.lowerRiskToReviewFirst, ["Xa-Pcq1BECc"]);
    assert.match(data.videos[0].riskTriageMeaning, /does not mean safe/i);
    assert.equal(data.videos[0].rightsStatus, "not_assessed");
    assert.equal(data.videos[0].reviewStatus, "human_review_required");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

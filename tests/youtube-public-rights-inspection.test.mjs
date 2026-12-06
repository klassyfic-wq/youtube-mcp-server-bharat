import test from "node:test";
import assert from "node:assert/strict";
import { registerPublicYoutubeRightsInspectionTool } from "../src/youtube-shorts-rights-tools.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}

test("batch inspection returns full video and public channel metadata without clearing rights", async () => {
  const server = fakeServer();
  registerPublicYoutubeRightsInspectionTool(server, { YOUTUBE_API_KEY: "test-key" });
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async url => {
    const request = new URL(url);
    requests.push(request);
    if (request.pathname.endsWith("/videos")) {
      return Response.json({ items: [{
        id: "Xa-Pcq1BECc",
        snippet: {
          title: "Duck",
          description: "Music: Example\nAnimation: Example Studio",
          channelId: "UC123",
          channelTitle: "Toyor Baby English",
          tags: ["kids", "song"],
        },
        status: { privacyStatus: "public", license: "creativeCommon", embeddable: true },
        contentDetails: { duration: "PT1M40S", licensedContent: false },
      }] });
    }
    return Response.json({ items: [{
      id: "UC123",
      snippet: { title: "Toyor Baby English", description: "Official channel description", customUrl: "@toyorbabyenglish", country: "JO" },
      brandingSettings: { channel: { keywords: "kids, songs" } },
    }] });
  };
  try {
    const response = await server.handlers.get("inspect_public_youtube_video_rights")({
      videoIds: ["Xa-Pcq1BECc", "Xa-Pcq1BECc", "tk52BJtW9SI"],
    });
    const data = JSON.parse(response.content[0].text);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].searchParams.get("part"), "snippet,status,contentDetails");
    assert.equal(requests[0].searchParams.get("id"), "Xa-Pcq1BECc,tk52BJtW9SI");
    assert.equal(requests[1].searchParams.get("part"), "snippet,brandingSettings");
    assert.equal(data.requestedCount, 3);
    assert.equal(data.uniqueCount, 2);
    assert.equal(data.videos[0].description, "Music: Example\nAnimation: Example Studio");
    assert.equal(data.videos[0].channel.description, "Official channel description");
    assert.equal(data.videos[0].licensedContent, false);
    assert.equal(data.videos[0].rightsStatus, "not_assessed");
    assert.equal(data.videos[0].reviewStatus, "human_review_required");
    assert.equal(data.videos[1].available, false);
    assert.match(data.evidenceLimits.join(" "), /not proof of ownership/);
    assert.match(data.note, /nothing was rendered/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("inspection requires API key and makes no network request", async () => {
  const server = fakeServer();
  registerPublicYoutubeRightsInspectionTool(server, {});
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected network request"); };
  try {
    const response = await server.handlers.get("inspect_public_youtube_video_rights")({ videoIds: ["Xa-Pcq1BECc"] });
    assert.equal(response.isError, true);
    assert.match(response.content[0].text, /YOUTUBE_API_KEY/);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

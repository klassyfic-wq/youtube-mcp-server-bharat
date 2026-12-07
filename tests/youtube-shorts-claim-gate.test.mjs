import test from "node:test";
import assert from "node:assert/strict";
import { registerYoutubeShortsRightsTools } from "../src/youtube-shorts-rights-tools.ts";
import { registerVideoRendererTools } from "../src/youtube-video-renderer-tools.ts";

function fakeServer() {
  const handlers = new Map();
  return { handlers, registerTool(name, _config, handler) { handlers.set(name, handler); } };
}

const completeRightsInput = {
  videoId: "Xa-Pcq1BECc",
  sourceProvider: "youtube",
  licenseMetadata: "creativeCommon",
  creatorPermissionConfirmed: false,
  thirdPartyAudioCleared: true,
  thirdPartyVisualsCleared: true,
  attributionPlan: "Credit creator and link to source under the applicable CC terms.",
  authorizedSourceFileProvided: true,
  humanReviewConfirmed: true,
};

test("evaluator blocks a reported claim until human-confirmed resolution evidence is supplied", async () => {
  const server = fakeServer();
  registerYoutubeShortsRightsTools(server);
  const response = await server.handlers.get("evaluate_short_source_rights")({
    ...completeRightsInput,
    licensedContent: true,
    contentOwnerClaimDisposition: "unresolved",
  });
  const data = JSON.parse(response.content[0].text);
  assert.equal(data.decision, "blocked");
  assert.equal(data.mayProceedToShortsPreview, false);
  assert.match(data.blockers.join(" "), /claim/);
});

test("evaluator allows a resolved claim only with evidence and all other attestations", async () => {
  const server = fakeServer();
  registerYoutubeShortsRightsTools(server);
  const response = await server.handlers.get("evaluate_short_source_rights")({
    ...completeRightsInput,
    licensedContent: true,
    contentOwnerClaimDisposition: "resolved",
    claimEvidenceReference: "case://copyright/claim-123-resolution",
  });
  const data = JSON.parse(response.content[0].text);
  assert.equal(data.decision, "approved_for_preview");
  assert.equal(data.mayProceedToShortsPreview, true);
  assert.match(data.ownershipWarning, /not proof/i);
});

test("licensedContent false is not treated as ownership approval", async () => {
  const server = fakeServer();
  registerYoutubeShortsRightsTools(server);
  const blocked = await server.handlers.get("evaluate_short_source_rights")({
    ...completeRightsInput,
    licensedContent: false,
  });
  const blockedData = JSON.parse(blocked.content[0].text);
  assert.equal(blockedData.decision, "blocked");

  const reviewed = await server.handlers.get("evaluate_short_source_rights")({
    ...completeRightsInput,
    licensedContent: false,
    contentOwnerClaimDisposition: "no_claim_reported",
  });
  const reviewedData = JSON.parse(reviewed.content[0].text);
  assert.equal(reviewedData.decision, "approved_for_preview");
  assert.match(reviewedData.ownershipWarning, /not proof/i);
});

test("evaluator requires a disposition when YouTube does not report licensedContent", async () => {
  const server = fakeServer();
  registerYoutubeShortsRightsTools(server);
  const response = await server.handlers.get("evaluate_short_source_rights")({
    ...completeRightsInput,
    licensedContent: null,
  });
  const data = JSON.parse(response.content[0].text);
  assert.equal(data.decision, "blocked");
  assert.match(data.blockers.join(" "), /did not provide/i);
});

test("actual Shorts renderer blocks unresolved claims before making a renderer request", async () => {
  const server = fakeServer();
  registerVideoRendererTools(server, { userId: "test-user" }, {});
  const response = await server.handlers.get("render_authorized_shorts_preview")({
    sourceVideoUrl: "https://media.example.test/authorized.mp4",
    startSeconds: 0,
    endSeconds: 30,
    licenseMetadata: "creativeCommon",
    creatorPermissionConfirmed: false,
    thirdPartyAudioCleared: true,
    thirdPartyVisualsCleared: true,
    attributionPlan: "Creator credit and source link.",
    authorizedSourceFileProvided: true,
    humanReviewConfirmed: true,
    licensedContent: true,
    contentOwnerClaimDisposition: "unresolved",
  });
  assert.equal(response.isError, true);
  assert.match(response.content[0].text, /claim/);
});

test("actual Shorts renderer does not treat licensedContent false as ownership approval", async () => {
  const server = fakeServer();
  registerVideoRendererTools(server, { userId: "test-user" }, {});
  const response = await server.handlers.get("render_authorized_shorts_preview")({
    sourceVideoUrl: "https://media.example.test/authorized.mp4",
    startSeconds: 0,
    endSeconds: 30,
    licenseMetadata: "creativeCommon",
    creatorPermissionConfirmed: false,
    thirdPartyAudioCleared: true,
    thirdPartyVisualsCleared: true,
    attributionPlan: "Creator credit and source link.",
    authorizedSourceFileProvided: true,
    humanReviewConfirmed: true,
    licensedContent: false,
  });
  assert.equal(response.isError, true);
  assert.match(response.content[0].text, /no claim flag is not proof/i);
});

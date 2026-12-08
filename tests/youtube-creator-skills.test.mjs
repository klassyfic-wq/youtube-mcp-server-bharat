import test from "node:test";
import assert from "node:assert/strict";
import { scoreYoutubeHook, lintYoutubePackaging, rankYoutubeOutliers, validateYoutubeChapters } from "../src/youtube-creator-skills.ts";

test("hook scoring is bounded and clearly heuristic", () => {
  const result = scoreYoutubeHook("You can save 30 minutes before your next video?");
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.equal(result.note.includes("not a predictor"), true);
});

test("packaging lint detects repeated thumbnail wording", () => {
  const result = lintYoutubePackaging("How to Make Better Videos", "Better Videos");
  assert.deepEqual(result.duplicateWords, ["better", "videos"]);
});

test("viral outlier analysis requires four videos per channel", () => {
  const rows = [10, 20, 30, 200].map((views) => ({channel:"A",title:"Video",views}));
  const result = rankYoutubeOutliers(rows, 2);
  assert.equal(result.skippedChannels.length, 0);
  assert.equal(result.outliers[0].multiple, 8);
  assert.equal(rankYoutubeOutliers(rows.slice(0,3)).skippedChannels[0].videoCount, 3);
});

test("chapter validation enforces YouTube minimums", () => {
  const valid = validateYoutubeChapters([{seconds:0,title:"Start"},{seconds:10,title:"Middle"},{seconds:20,title:"End"}],30);
  assert.equal(valid.valid,true);
  const invalid = validateYoutubeChapters([{seconds:5,title:"Start"},{seconds:8,title:"Next"}],30);
  assert.equal(invalid.valid,false);
});

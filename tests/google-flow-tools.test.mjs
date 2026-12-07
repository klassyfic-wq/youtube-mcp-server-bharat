import test from "node:test";
import assert from "node:assert/strict";
import { buildGoogleFlowProject } from "../src/google-flow-tools.ts";

const brief = {
  title: "Little Forest Adventure",
  topic: "A child explores a forest",
  language: "English",
  audience: "young children",
  aspectRatio: "16:9",
  tone: "warm, playful, cinematic",
  durationMinutes: 0.2,
};

test("builds one consistent Google Flow prompt per saved scene", () => {
  const project = buildGoogleFlowProject("861d38bc-7501-40a2-89af-d43ff0c1b370", brief, {
    totalDurationSeconds: 12,
    scenes: [
      { sceneNumber: 1, durationSeconds: 6, narration: "A child enters the forest.", visualPrompt: "A curious child walking into a sunlit forest, wide shot." },
      { sceneNumber: 2, durationSeconds: 6, narration: "A butterfly lands nearby.", visualPrompt: "A colorful butterfly lands on a flower beside the child, close shot." },
    ],
  });
  assert.equal(project.sceneCount, 2);
  assert.equal(project.totalDurationSeconds, 12);
  assert.equal(project.scenes.length, 2);
  assert.match(project.scenes[0].prompt, /Scene 1 of 2/);
  assert.match(project.scenes[1].prompt, /Scene 2 of 2/);
  assert.match(project.continuityGuide, /visually consistent across all scenes/);
  assert.match(project.scenes[0].prompt, /do not display this as text/i);
  assert.equal(project.integrationMode, "manual-google-flow-export");
  assert.deepEqual(project.expectedObjectPaths, [
    "google-flow-imports/861d38bc-7501-40a2-89af-d43ff0c1b370/scene-1.mp4",
    "google-flow-imports/861d38bc-7501-40a2-89af-d43ff0c1b370/scene-2.mp4",
  ]);
  assert.match(project.uploadInstructions.join(" "), /private media bucket/);
  assert.match(project.costNote, /makes no Google Flow, Vertex AI, or paid media API request/);
});

test("rejects non-sequential or malformed scene plans", () => {
  assert.throws(() => buildGoogleFlowProject("861d38bc-7501-40a2-89af-d43ff0c1b370", brief, {
    scenes: [{ sceneNumber: 2, durationSeconds: 6, narration: "Narration.", visualPrompt: "A clear visual prompt." }],
  }), /sequential/);
});

test("rejects an invalid job identifier", () => {
  assert.throws(() => buildGoogleFlowProject("not-a-uuid", brief, { scenes: [] }), /jobId/);
});

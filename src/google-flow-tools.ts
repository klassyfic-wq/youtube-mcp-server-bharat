import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Props } from "./utils.ts";

type FlowEnv = Env;
type VideoJob = {
  jobId: string;
  userId: string;
  brief: {
    title?: string;
    topic: string;
    language: string;
    audience: string;
    aspectRatio: "16:9" | "9:16" | "1:1";
    tone: string;
    durationMinutes: number;
  };
  stage: string;
  artifacts?: Record<string, string>;
  updatedAt?: string;
};
type Scene = {
  sceneNumber: number;
  durationSeconds: number;
  narration: string;
  visualPrompt: string;
  onScreenText?: string;
  transition?: string;
};
type ScenePlan = { scenes: Scene[]; totalDurationSeconds?: number };

const TTL_SECONDS = 30 * 24 * 60 * 60;
const jobKey = (userId: string, jobId: string) => `youtube:video-job:${userId}:${jobId}`;
const scenesKey = (userId: string, jobId: string) => `youtube:video-scenes:${userId}:${jobId}`;
const flowProjectKey = (userId: string, jobId: string) => `youtube:google-flow-project:${userId}:${jobId}`;

export type GoogleFlowProject = {
  jobId: string;
  title: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  language: string;
  audience: string;
  tone: string;
  totalDurationSeconds: number;
  sceneCount: number;
  continuityGuide: string;
  workflow: string[];
  scenes: Array<{
    sceneNumber: number;
    durationSeconds: number;
    narrationContext: string;
    transition: string;
    prompt: string;
  }>;
  integrationMode: "manual-google-flow-export";
  costNote: string;
  uploadInstructions: string[];
  expectedObjectPaths: string[];
};

export function buildGoogleFlowProject(jobId: string, brief: VideoJob["brief"], plan: ScenePlan): GoogleFlowProject {
  if (!z.string().uuid().safeParse(jobId).success) throw new Error("Invalid jobId.");
  if (!Array.isArray(plan.scenes) || plan.scenes.length < 1 || plan.scenes.length > 60) {
    throw new Error("A saved scene plan with 1 to 60 scenes is required.");
  }
  const scenes = [...plan.scenes].sort((a, b) => a.sceneNumber - b.sceneNumber);
  if (scenes.some((scene, index) =>
    scene.sceneNumber !== index + 1 ||
    !Number.isInteger(scene.durationSeconds) ||
    scene.durationSeconds < 3 || scene.durationSeconds > 180 ||
    typeof scene.visualPrompt !== "string" || scene.visualPrompt.trim().length < 10 ||
    typeof scene.narration !== "string" || !scene.narration.trim()
  )) {
    throw new Error("Scene plan is invalid: scene numbers must be sequential and every scene needs narration, a visual prompt, and a 3-180 second duration.");
  }
  const totalDurationSeconds = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  const aspectRatio = brief.aspectRatio;
  const continuityGuide = [
    `Create a cohesive ${brief.tone} video for ${brief.audience}.`,
    `Target language: ${brief.language}. Video aspect ratio: ${aspectRatio}.`,
    "Keep recurring characters, wardrobe, age, proportions, colors, props, and locations visually consistent across all scenes.",
    "Use cinematic composition, natural motion, stable anatomy, coherent physics, and clean scene-to-scene continuity.",
    "Do not render readable text, subtitles, captions, logos, labels, UI, or watermarks. Add all readable text later in the Klassyfic renderer.",
    "Avoid sudden character redesigns, face morphing, duplicated limbs, flicker, jump cuts inside a scene, and unintended camera shake.",
  ].join(" ");
  const workflow = [
    "Open Google Flow and create a new video project.",
    "Use the requested aspect ratio for every generated clip.",
    "Generate one clip per scene using the matching scene prompt and duration.",
    "If Flow offers reference images or ingredients, reuse the same approved character/reference image for every scene where that character appears.",
    "Review each clip for character consistency, motion artifacts, and unwanted generated text before exporting.",
    "Export the scene clips as MP4 files. Keep the scene numbers in their filenames.",
    "Import the exported MP4 clips into Klassyfic for narration, subtitles, stitching, and private preview. Do not publish automatically.",
  ];
  return {
    jobId,
    title: brief.title?.trim() || brief.topic,
    aspectRatio,
    language: brief.language,
    audience: brief.audience,
    tone: brief.tone,
    totalDurationSeconds,
    sceneCount: scenes.length,
    continuityGuide,
    workflow,
    integrationMode: "manual-google-flow-export",
    costNote: "Prompt preparation makes no Google Flow, Vertex AI, or paid media API request. Google Flow generation consumes the credits/allowance shown in the Google account. Cloud Storage uploads may incur normal storage charges.",
    uploadInstructions: [
      "Export one MP4 clip per scene from Google Flow.",
      "In Google Cloud Console, open the same private media bucket mounted by the Klassyfic Cloud Run renderer (the bucket_name Terraform output).",
      "Upload each clip using the exact object name listed in expectedObjectPaths. Keep the bucket private; do not make objects public.",
      "After upload, call import_google_flow_scene_clips with this jobId and all scene numbers.",
      "Ensure each scene has voiceover audio, then call render_video_preview. Imported Flow clips replace still images and bypass Vertex AI motion.",
    ],
    expectedObjectPaths: scenes.map(scene => "google-flow-imports/" + jobId + "/scene-" + scene.sceneNumber + ".mp4"),
    scenes: scenes.map(scene => ({
      sceneNumber: scene.sceneNumber,
      durationSeconds: scene.durationSeconds,
      narrationContext: scene.narration,
      transition: scene.transition ?? "cut",
      prompt: [
        `Scene ${scene.sceneNumber} of ${scenes.length}. Generate one continuous video clip, target duration ${scene.durationSeconds} seconds, aspect ratio ${aspectRatio}.`,
        `Continuity and art direction: ${continuityGuide}`,
        `Visual action and composition: ${scene.visualPrompt.trim()}`,
        `Narrative context only (do not display this as text): ${scene.narration.trim()}`,
        "Animate the described subject and environment naturally. Maintain the same identity and visual design as the other scenes. Keep the main subject clearly framed and leave clean visual space for subtitles to be added later. No text, subtitles, logos, labels, UI, or watermark.",
      ].join("\n\n"),
    })),
  };
}

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  console.error("Google Flow project preparation failed:", error instanceof Error ? error.message : "unknown error");
  return {
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Google Flow project preparation failed." }],
    isError: true,
  };
}

export function registerGoogleFlowTools(server: McpServer, authProps: Props | undefined, env: FlowEnv) {
  server.registerTool(
    "prepare_google_flow_project",
    {
      description: "Prepare scene-by-scene Google Flow video prompts from an existing Klassyfic video job and saved AI storyboard. This is a prompt/export bridge only: it does not call Google Flow, Vertex AI, or any paid media API.",
      inputSchema: { jobId: z.string().uuid() },
    },
    async ({ jobId }) => {
      try {
        const userId = authProps?.userId;
        if (!userId) throw new Error("Authentication required.");
        const rawJob = await env.OAUTH_KV.get(jobKey(userId, jobId));
        if (!rawJob) throw new Error("Video job not found or expired.");
        const job = JSON.parse(rawJob) as VideoJob;
        if (job.userId !== userId) throw new Error("Video job does not belong to this account.");
        const rawPlan = await env.OAUTH_KV.get(scenesKey(userId, jobId));
        if (!rawPlan) throw new Error("Saved scene plan not found. Run plan_video_scenes or create_topic_video_plan first.");
        const plan = JSON.parse(rawPlan) as ScenePlan;
        const project = buildGoogleFlowProject(jobId, job.brief, plan);
        const key = flowProjectKey(userId, jobId);
        await env.OAUTH_KV.put(key, JSON.stringify(project), { expirationTtl: TTL_SECONDS });
        job.artifacts = { ...(job.artifacts ?? {}), googleFlowProject: `kv://${key}` };
        job.updatedAt = new Date().toISOString();
        await env.OAUTH_KV.put(jobKey(userId, jobId), JSON.stringify(job), { expirationTtl: TTL_SECONDS });
        return result({
          ...project,
          artifactRef: `kv://${key}`,
          nextAction: "Generate and export clips in Google Flow, upload them privately to the existing Cloud Run media bucket using expectedObjectPaths, then call import_google_flow_scene_clips and render_video_preview.",
          note: "Google Flow generation and export remain manual because no supported public Flow API is integrated. This tool only prepares prompts and object paths; it does not call Flow, upload files, or publish to YouTube.",
        });
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.registerTool(
    "import_google_flow_scene_clips",
    {
      description: "Attach privately uploaded Google Flow MP4 scene clips from the existing Cloud Run media bucket to a saved Klassyfic video manifest. Upload each MP4 to google-flow-imports/<jobId>/scene-<number>.mp4 first. The renderer verifies and consumes the files from its private shared bucket mount; no public object access, Vertex API, YouTube upload, or publishing is used.",
      inputSchema: { jobId: z.string().uuid(), sceneNumbers: z.array(z.number().int().positive().max(60)).min(1).max(60) },
    },
    async ({ jobId, sceneNumbers }) => {
      try {
        const userId = authProps?.userId;
        if (!userId) throw new Error("Authentication required.");
        if (new Set(sceneNumbers).size !== sceneNumbers.length) throw new Error("Scene numbers must be unique.");
        const rawJob = await env.OAUTH_KV.get(jobKey(userId, jobId));
        if (!rawJob) throw new Error("Video job not found or expired.");
        const job = JSON.parse(rawJob) as VideoJob;
        if (job.userId !== userId) throw new Error("Video job does not belong to this account.");
        const manifestStorageKey = "youtube:video-media-manifest:" + userId + ":" + jobId;
        const rawManifest = await env.OAUTH_KV.get(manifestStorageKey);
        if (!rawManifest) throw new Error("Media manifest not found. Prepare the media manifest first.");
        const manifest = JSON.parse(rawManifest) as { jobId?: string; voiceoverTracks?: Array<Record<string, unknown> & { sceneNumber: number }> };
        if (manifest.jobId !== jobId || !Array.isArray(manifest.voiceoverTracks) || !manifest.voiceoverTracks.length) throw new Error("Saved media manifest is invalid.");
        const missing = sceneNumbers.filter(number => !manifest.voiceoverTracks!.some(track => track.sceneNumber === number));
        if (missing.length) throw new Error("Unknown scene number(s): " + missing.join(", ") + ".");
        for (const number of sceneNumbers) {
          const track = manifest.voiceoverTracks.find(item => item.sceneNumber === number)!;
          track.googleFlowAssetPath = "google-flow-imports/" + jobId + "/scene-" + number + ".mp4";
          delete track.imageArtifactRef;
          delete track.imageStatus;
        }
        await env.OAUTH_KV.put(manifestStorageKey, JSON.stringify(manifest), { expirationTtl: TTL_SECONDS });
        job.artifacts = { ...(job.artifacts ?? {}), googleFlowScenes: "kv://" + manifestStorageKey };
        job.updatedAt = new Date().toISOString();
        await env.OAUTH_KV.put(jobKey(userId, jobId), JSON.stringify(job), { expirationTtl: TTL_SECONDS });
        return result({ jobId, status: "google_flow_clips_attached", importedSceneNumbers: sceneNumbers, expectedObjectPaths: sceneNumbers.map(number => "google-flow-imports/" + jobId + "/scene-" + number + ".mp4"), nextAction: "Ensure every listed MP4 exists in the private Cloud Run media bucket and every scene has generated voiceover audio, then call render_video_preview.", note: "This attaches private bucket paths; it does not upload files or verify their existence yet. The renderer validates each MP4 before rendering. Vertex AI motion is disabled for imported Flow scenes. No YouTube upload or publishing occurs." });
      } catch (error) {
        return failure(error);
      }
    },
  );
}

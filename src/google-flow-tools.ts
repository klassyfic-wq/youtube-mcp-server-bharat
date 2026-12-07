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
    costNote: "Prompt preparation uses the already saved scene plan and makes no Google Flow, Vertex AI, or paid media API request. Google Flow generation consumes the credits/allowance shown in the user's Google account.",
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
          nextAction: "Open Google Flow, create one clip for each returned scene prompt, export the MP4 clips, then use the Klassyfic Flow-import step once the export-import connector is enabled.",
          note: "This does not claim an official Google Flow API integration. Google Flow remains a manual generation/export step; no video was generated, uploaded, or published by this tool.",
        });
      } catch (error) {
        return failure(error);
      }
    },
  );
}

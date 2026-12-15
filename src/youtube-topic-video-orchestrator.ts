import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Props } from "./utils.ts";
import { callAiProvider, type AiProviderEnv } from "./ai-provider.ts";

type OrchestratorEnv = Env & AiProviderEnv & {
  IMAGE_API_URL?: string; IMAGE_API_KEY?: string; IMAGE_MODEL?: string;
  TTS_API_URL?: string; TTS_API_KEY?: string; TTS_MODEL?: string; TTS_VOICE?: string;
  RENDERER_API_URL?: string; RENDERER_API_KEY?: string; MEDIA_BASE_URL?: string;
};
const TTL = 30 * 24 * 60 * 60;
const jobKey = (u: string, j: string) => `youtube:video-job:${u}:${j}`;
const scriptKey = (u: string, j: string) => `youtube:video-script:${u}:${j}`;
const scenesKey = (u: string, j: string) => `youtube:video-scenes:${u}:${j}`;
const manifestKey = (u: string, j: string) => `youtube:video-media-manifest:${u}:${j}`;
const audioKey = (u: string, j: string, n: number) => `youtube:video-audio:${u}:${j}:${n}`;
const imageKey = (u: string, j: string, n: number) => `youtube:video-image:${u}:${j}:${n}`;
const audioGrantKey = (t: string) => `youtube:audio-download-grant:${t}`;
const imageGrantKey = (t: string) => `youtube:image-download-grant:${t}`;
const idempotencyKey = (u: string, k: string) => `youtube:topic-video-idempotency:${u}:${k}`;

const ScriptSchema = z.object({
  title: z.string().trim().min(1).max(100),
  hook: z.string().trim().min(1).max(600),
  outline: z.array(z.string().trim().min(1).max(500)).min(3).max(12),
  narration: z.string().trim().min(100).max(20000),
  description: z.string().trim().min(1).max(5000),
  tags: z.array(z.string().trim().min(1).max(30)).max(15),
  factCheckNotes: z.array(z.string().trim().min(1).max(500)).max(20),
});
const PlanSchema = z.object({
  scenes: z.array(z.object({
    sceneNumber: z.number().int().min(1),
    durationSeconds: z.number().int().min(3).max(180),
    narration: z.string().trim().min(1).max(3000),
    visualPrompt: z.string().trim().min(10).max(1200),
    onScreenText: z.string().trim().max(180),
    transition: z.enum(["cut", "fade", "dissolve", "slide"]),
  })).length(3),
  totalDurationSeconds: z.number().positive(),
});
function response(value: unknown) { return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] }; }
function fail(error: unknown) {
  console.error("Topic video orchestration failed:", error instanceof Error ? error.message : "unknown error");
  return { content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Topic video orchestration failed." }], isError: true };
}
function token() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join(""); }
function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
  return btoa(binary);
}
function fromBase64(value: string) {
  const binary = atob(value); const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function srtTime(seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), milli = ms % 1000;
  return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")},${String(milli).padStart(3,"0")}`;
}
function splitCaption(value: string) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 8) chunks.push(words.slice(i, i + 8).join(" "));
  return chunks.length ? chunks : [value.trim()];
}
function cleanHttps(value: string, name: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error(name + " must be a clean HTTPS URL without credentials, query, or fragment.");
  return url;
}
async function generateImage(env: OrchestratorEnv, prompt: string, aspectRatio: string) {
  const usesDedicated = Boolean(env.IMAGE_API_URL);
  const endpointValue = env.IMAGE_API_URL ?? env.TTS_API_URL?.replace(/\/v1\/audio\/speech\/?$/, "/v1/images/generations");
  const key = usesDedicated ? (env.IMAGE_API_KEY ?? env.TTS_API_KEY) : env.TTS_API_KEY;
  const model = env.IMAGE_MODEL ?? "gemini-2.5-flash-image";
  if (!endpointValue || !key) throw new Error("Image provider configuration is incomplete; no image request was sent.");
  const endpoint = cleanHttps(endpointValue, "IMAGE_API_URL");
  const visualPrompt = prompt + " Create cinematic high-quality artwork only. Do not render text, letters, numbers, captions, subtitles, logos, labels, signs, watermarks, or pseudo-text.";
  const result = await fetch(endpoint, {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ model, prompt: visualPrompt, n: 1, size: aspectRatio === "9:16" ? "1024x1792" : aspectRatio === "1:1" ? "1024x1024" : "1792x1024", response_format: "b64_json" }),
    signal: AbortSignal.timeout(120000),
  });
  if (!result.ok) throw new Error("Image provider returned HTTP " + result.status + ".");
  const payload = await result.json() as { data?: Array<{ b64_json?: string }> };
  const encoded = payload.data?.[0]?.b64_json;
  if (typeof encoded !== "string" || !encoded || encoded.length > 8_388_616) throw new Error("Image provider returned no bounded Base64 image.");
  const bytes = fromBase64(encoded);
  if (!bytes.length || bytes.length > 6 * 1024 * 1024) throw new Error("Generated image exceeds the 6 MiB limit.");
  const png = bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  const jpeg = bytes.length >= 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if (!png && !jpeg) throw new Error("Image provider did not return a PNG or JPEG.");
  return { bytes, format: png ? "png" as const : "jpeg" as const, contentType: png ? "image/png" : "image/jpeg", model };
}
async function generateAudio(env: OrchestratorEnv, textValue: string, voice: string) {
  if (!env.TTS_API_URL || !env.TTS_API_KEY || !env.TTS_MODEL) throw new Error("TTS provider configuration is incomplete; no speech request was sent.");
  const endpoint = cleanHttps(env.TTS_API_URL, "TTS_API_URL");
  const result = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.TTS_API_KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ model: env.TTS_MODEL, voice, input: textValue, response_format: "mp3", sample_rate: 48000 }),
    signal: AbortSignal.timeout(120000),
  });
  if (!result.ok) throw new Error("TTS provider returned HTTP " + result.status + ".");
  const contentType = (result.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("audio/mpeg") && !contentType.includes("audio/mp3")) throw new Error("TTS provider returned an unsupported audio content type.");
  const bytes = new Uint8Array(await result.arrayBuffer());
  if (!bytes.length || bytes.length > 18 * 1024 * 1024) throw new Error("Generated audio is empty or exceeds the 18 MiB limit.");
  return { bytes, contentType };
}
export function registerTopicVideoOrchestrator(server: McpServer, authProps: Props | undefined, env: OrchestratorEnv) {
  server.registerTool("create_topic_video_private_preview", {
    description: "Free code-based Paper Cut animation pipeline: creates a deterministic three-scene storyboard from the topic, renders original SVG character animation frames with FFmpeg, adds generated instrumental audio and captions, and queues a private MP4 preview. Does not call image, text-generation, speech, or AI-video providers. Never uploads or publishes to YouTube.",
    inputSchema: {
      topic: z.string().trim().min(3).max(500),
      title: z.string().trim().min(1).max(100),
      language: z.string().trim().min(2).max(40),
      durationMinutes: z.number().min(0.25).max(10),
      audience: z.string().trim().min(2).max(200),
      aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
      tone: z.string().trim().min(2).max(100).default("clear and engaging"),
      voiceId: z.string().trim().min(1).max(100).optional(),
      researchContext: z.string().trim().max(12000).optional(),
      idempotencyKey: z.string().uuid().optional(),
    },
  }, async input => {
    try {
      const userId = authProps?.userId;
      if (!userId) throw new Error("Authentication required. Connect your YouTube account first.");
      const rendererKey = env.RENDERER_API_KEY ?? env.TTS_API_KEY;
      const rendererUrlValue = env.RENDERER_API_URL ?? (env.TTS_API_URL ? new URL(env.TTS_API_URL).origin : undefined);
      if (!rendererKey || !rendererUrlValue || !env.MEDIA_BASE_URL) throw new Error("Renderer or private media delivery configuration is incomplete; no media provider was called.");
      const rendererBase = cleanHttps(rendererUrlValue, "RENDERER_API_URL");
      const mediaBase = cleanHttps(env.MEDIA_BASE_URL, "MEDIA_BASE_URL");
      const languageCode = input.language.trim().toLowerCase();
      const defaultVoice = /^(mr|marathi)([-_\s]|$)/.test(languageCode) ? env.TTS_VOICE : undefined;
      const voice = input.voiceId ?? defaultVoice;
      if (!voice) throw new Error("A voiceId matching the requested language is required. The configured default voice is Marathi and will not be used for a different language; no provider was called.");
      if (input.idempotencyKey) {
        const existing = await env.OAUTH_KV.get(idempotencyKey(userId, input.idempotencyKey));
        if (existing) return response({ jobId: existing, status: "already_started", nextAction: "Use get_video_job_status or get_video_render_status; this idempotency key will not create duplicate provider charges." });
      }
      const jobId = crypto.randomUUID();
      const brief = { topic: input.topic, title: input.title, language: input.language, durationMinutes: input.durationMinutes, audience: input.audience, aspectRatio: input.aspectRatio, tone: input.tone, voiceId: voice };
      const targetSeconds = Math.round(input.durationMinutes * 60);
      if (targetSeconds < 9 || targetSeconds > 90) throw new Error("Free Paper Cut animation currently supports 9 to 90 seconds. Choose up to 90 seconds.");
      const topic = input.topic.trim().replace(/\\s+/g, " ");
      const title = input.title.trim();
      const language = input.language.trim();
      const isMarathi = /^(mr|marathi)([-_\\s]|$)/i.test(language);
      const sceneTexts = isMarathi
        ? [`चला, आज पाहूया — ${topic}.`, `${topic} मधील एक सुंदर क्षण अनुभवूया.`, `ही होती ${topic} ची छोटीशी गोष्ट. पुन्हा भेटूया!`]
        : [`Let's begin our story about ${topic}.`, `Here is a special moment from ${topic}.`, `And that is our little story about ${topic}. See you again!`];
      const baseDuration = Math.floor(targetSeconds / 3);
      const remainder = targetSeconds % 3;
      const actions = ["walk", "talk", "jump"] as const;
      const expressions = ["happy", "thinking", "surprised"] as const;
      const scenes = sceneTexts.map((narration, index) => ({
        sceneNumber: index + 1,
        durationSeconds: baseDuration + (index < remainder ? 1 : 0),
        narration,
        onScreenText: index === 0 ? title : topic.slice(0, 70),
        transition: index === 0 ? "cut" as const : "dissolve" as const,
        paperCutAction: actions[index],
        paperCutExpression: expressions[index],
      }));
      const total = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
      const jobId = crypto.randomUUID();
      const brief = { topic, title, language, durationMinutes: input.durationMinutes, audience: input.audience, aspectRatio: input.aspectRatio, tone: input.tone, visualEngine: "code-based-paper-cut", providerCost: 0 };
      const now = new Date().toISOString();
      const script = { title, hook: sceneTexts[0], outline: scenes.map(scene => scene.onScreenText), narration: sceneTexts.join(" "), description: title + " — code-generated Paper Cut animation.", tags: ["Klassyfic", "Paper Cut", "Animation"], factCheckNotes: ["Narration is a deterministic template; review wording before publishing."] };
      const scenePlan = { scenes, totalDurationSeconds: total };
      await env.OAUTH_KV.put(jobKey(userId, jobId), JSON.stringify({ jobId, userId, brief, stage: "render", status: "in_progress", artifacts: { script: `kv://${scriptKey(userId,jobId)}`, scenePlan: `kv://${scenesKey(userId,jobId)}`, videoPreview: `renderer://${jobId}` }, createdAt: now, updatedAt: now }), { expirationTtl: TTL });
      await Promise.all([
        env.OAUTH_KV.put(scriptKey(userId, jobId), JSON.stringify(script), { expirationTtl: TTL }),
        env.OAUTH_KV.put(scenesKey(userId, jobId), JSON.stringify(scenePlan), { expirationTtl: TTL }),
      ]);
      if (input.idempotencyKey) await env.OAUTH_KV.put(idempotencyKey(userId, input.idempotencyKey), jobId, { expirationTtl: TTL });
      let cursor = 0;
      const cues: Array<{ start: number; end: number; text: string }> = [];
      const tracks = scenes.map(scene => {
        const start = cursor; const end = start + scene.durationSeconds; cursor = end;
        cues.push({ start, end, text: scene.narration });
        return { sceneNumber: scene.sceneNumber, startSeconds: start, durationSeconds: scene.durationSeconds, narrationText: scene.narration, onScreenText: scene.onScreenText, paperCutAction: scene.paperCutAction, paperCutExpression: scene.paperCutExpression, transition: scene.transition };
      });
      const subtitleSrt = cues.map((cue,index)=>`${index+1}\\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\\n${cue.text}\\n`).join("\\n");
      const renderManifest = { schemaVersion: 1, jobId, language, title, targetDurationSeconds: total, aspectRatio: input.aspectRatio, renderMode: "paper_cut", programmaticAudioMode: "music_only", voiceoverTracks: tracks, subtitles: { format: "srt", content: subtitleSrt }, renderer: { engine: "ffmpeg-svg-frames", status: "queued" } };
      await env.OAUTH_KV.put(manifestKey(userId, jobId), JSON.stringify(renderManifest), { expirationTtl: TTL });
      const renderResponse = await fetch(new URL("/render", rendererBase), {
        method: "POST", headers: { Authorization: "Bearer " + rendererKey, "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, manifest: renderManifest }), signal: AbortSignal.timeout(30000),
      });
      if (renderResponse.status !== 202) {
        const detail = (await renderResponse.text().catch(()=>"" )).slice(0,500);
        throw new Error("Renderer did not queue the free code-based preview (HTTP " + renderResponse.status + "): " + detail);
      }
      const queued = await renderResponse.json().catch(()=>({})) as { jobId?: string; executionMode?: string; dispatchOutcomeUnknown?: boolean };
      if (queued.jobId !== jobId || queued.executionMode !== "cloud-run-jobs" || queued.dispatchOutcomeUnknown === true) {
        throw new Error("Renderer returned incomplete or ambiguous dispatch metadata; check job status before retrying.");
      }
      return response({ jobId, status: "queued", stage: "render", sceneCount: 3, totalDurationSeconds: total, script, scenePlan, visualEngine: "code-based-paper-cut", externalMediaProvidersCalled: false, renderer: queued, nextAction: "Call get_video_render_status until preview_ready, then create_video_preview_link. The MP4 remains private; no YouTube upload or publish occurred.", note: "SVG character frames, captions and synthetic instrumental audio are generated locally with the renderer. No paid AI image, speech, script or video provider is called." });
    } catch (error) { return fail(error); }
  });
}

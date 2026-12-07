import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

/**
 * This is an explicit rights-attestation gate, not a legal verification service.
 * It prevents a CC metadata label alone from authorizing source-media processing.
 */
export function registerYoutubeShortsRightsTools(server: McpServer) {
  server.registerTool(
    "evaluate_short_source_rights",
    {
      description: "Evaluate rights attestations for a YouTube or other openly licensed video source before Shorts editing. A license label alone never clears third-party music/footage. This tool does not independently verify legal ownership or permission and does not download or edit media.",
      inputSchema: {
        videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/).optional(),
        sourceId: z.string().trim().min(1).max(200).optional(),
        sourceProvider: z.enum(["youtube", "internetArchive", "other"]).default("youtube"),
        licenseMetadata: z.enum(["creativeCommon", "youtube", "unknown"]),
        creatorPermissionConfirmed: z.boolean().describe("For standard/unknown licence, confirm documented permission from the rights holder."),
        thirdPartyAudioCleared: z.boolean().describe("Confirm music, voice, and other third-party audio are cleared or removed."),
        thirdPartyVisualsCleared: z.boolean().describe("Confirm stock footage, images, guests, and other third-party visuals are cleared or removed."),
        attributionPlan: z.string().trim().max(2000).default(""),
        authorizedSourceFileProvided: z.boolean().describe("Confirm the source media file was supplied by the rights holder or obtained through a permitted source."),
        humanReviewConfirmed: z.boolean().default(false).describe("Confirm a human inspected the source and supporting permission/licence evidence."),
        licensedContent: z.boolean().nullable().optional().describe("YouTube contentDetails.licensedContent claim signal; null/omitted means not reported."),
        contentOwnerClaimDisposition: z.enum(["unknown", "unresolved", "resolved", "no_claim_reported", "not_reported"]).default("unknown").describe("Human-reviewed disposition of YouTube's content-owner claim signal. This is not a legal ownership verdict."),
        claimEvidenceReference: z.string().trim().min(1).max(2000).optional().describe("Reference/URL or internal evidence ID supporting a resolved claim disposition."),
      },
    },
    async (input) => {
      if (!input.videoId && !input.sourceId) return result({ decision: "blocked", mayProceedToShortsPreview: false, blockers: ["Provide a YouTube videoId or a sourceId from an authorized catalog."], note: "No media was fetched, rendered, uploaded or published." });
      const blockers: string[] = [];
      if (input.licensedContent === true && input.contentOwnerClaimDisposition !== "resolved") blockers.push("YouTube reports a content-owner claim. Shorts preview is blocked until a human verifies that the claim is resolved.");
      if (input.licensedContent === false && !["no_claim_reported", "resolved"].includes(input.contentOwnerClaimDisposition)) blockers.push("YouTube reports no claim flag, but a human must explicitly record no_claim_reported or provide a documented resolved disposition; this flag does not prove ownership.");
      if ((input.licensedContent === null || input.licensedContent === undefined) && !["not_reported", "resolved"].includes(input.contentOwnerClaimDisposition)) blockers.push("YouTube did not provide a claim signal. Record not_reported after human review; absence of this field does not prove ownership.");
      if (input.contentOwnerClaimDisposition === "unresolved" || input.contentOwnerClaimDisposition === "unknown") blockers.push("Content-owner claim disposition is unresolved or unknown.");
      if (input.contentOwnerClaimDisposition === "resolved" && !input.claimEvidenceReference?.trim()) blockers.push("Provide a claim resolution evidence reference before marking the content-owner claim resolved.");
      if (input.licenseMetadata !== "creativeCommon" && !input.creatorPermissionConfirmed) {
        blockers.push("Documented creator/rightsholder permission is required for a standard or unknown licence.");
      }
      if (!input.thirdPartyAudioCleared) blockers.push("Third-party audio rights are not confirmed; clear or remove music/voice before editing.");
      if (!input.thirdPartyVisualsCleared) blockers.push("Third-party visual rights are not confirmed; clear or remove footage/images before editing.");
      if (!input.authorizedSourceFileProvided) blockers.push("An authorized source media file has not been provided.");
      if (input.licenseMetadata === "creativeCommon" && !input.attributionPlan.trim()) {
        blockers.push("Provide an attribution plan for the Creative Commons source.");
      }
      if (!input.humanReviewConfirmed) {
        blockers.push("Human review of the source and supporting rights evidence is still required.");
      }
      return result({
        videoId: input.videoId ?? null,
        sourceId: input.sourceId ?? input.videoId,
        sourceProvider: input.sourceProvider,
        decision: blockers.length === 0 ? "approved_for_preview" : blockers.some(blocker => blocker.startsWith("Human review")) && blockers.length === 1 ? "attestations_complete_pending_human_review" : "blocked",
        mayProceedToShortsPreview: blockers.length === 0,
        blockers,
        attributionPlan: input.attributionPlan.trim() || null,
        licensedContent: input.licensedContent ?? null,
        contentOwnerClaimDisposition: input.contentOwnerClaimDisposition,
        claimEvidenceReference: input.claimEvidenceReference?.trim() || null,
        ownershipWarning: "licensedContent=false or no_claim_reported is not proof that the uploader owns the work or that third-party rights are cleared.",
        verification: "User-supplied attestations only; not independently verified legal clearance.",
        nextAction: blockers.length ? "Resolve every blocker and submit the rights assessment again." : "Rights attestations and human review are complete. The separate render_authorized_shorts_preview tool still requires the same attestations and an allowlisted authorized source URL.",
        note: "No source video was fetched, downloaded, modified, rendered, uploaded, or published.",
      });
    },
  );
}

type PublicYoutubeRightsEnv = { YOUTUBE_API_KEY?: string };

type YoutubeVideoResource = {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    publishedAt?: string;
    tags?: string[];
    categoryId?: string;
    defaultLanguage?: string;
    defaultAudioLanguage?: string;
  };
  status?: {
    privacyStatus?: string;
    license?: "youtube" | "creativeCommon";
    embeddable?: boolean;
  };
  contentDetails?: {
    duration?: string;
    licensedContent?: boolean;
  };
};

type YoutubeChannelResource = {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    customUrl?: string;
    country?: string;
  };
  brandingSettings?: {
    channel?: {
      title?: string;
      description?: string;
      keywords?: string;
      country?: string;
    };
  };
};

async function youtubeMetadata<T>(url: URL): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const detail = await response.text();
    console.error("YouTube rights inspection API failed:", response.status, detail.slice(0, 300));
    throw new Error(`YouTube Data API returned HTTP ${response.status}. Check API key, quota, and YouTube Data API v3 enablement.`);
  }
  return response.json() as Promise<T>;
}

/**
 * Fetches public YouTube API metadata for independent review. This is evidence
 * collection only: neither a CC label nor licensedContent=false proves ownership.
 */
export function registerPublicYoutubeRightsInspectionTool(
  server: McpServer,
  env: PublicYoutubeRightsEnv,
) {
  server.registerTool(
    "inspect_public_youtube_video_rights",
    {
      description: "Fetch public YouTube video descriptions, license/privacy metadata, licensedContent flags, and the associated public channel descriptions for up to 50 video IDs in one call. Evidence collection only: this does not prove uploader ownership, clear third-party rights, fetch media/captions, or authorize Shorts processing.",
      inputSchema: {
        videoIds: z.array(z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/)).min(1).max(50)
          .describe("One to 50 YouTube video IDs. Duplicate IDs are removed before the API request."),
      },
    },
    async ({ videoIds }) => {
      try {
        if (!env.YOUTUBE_API_KEY) {
          throw new Error("YOUTUBE_API_KEY is not configured. No API request was made.");
        }

        const uniqueVideoIds = [...new Set(videoIds)];
        const videosUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
        videosUrl.search = new URLSearchParams({
          part: "snippet,status,contentDetails",
          id: uniqueVideoIds.join(","),
          key: env.YOUTUBE_API_KEY,
        }).toString();
        const videoData = await youtubeMetadata<{ items?: YoutubeVideoResource[] }>(videosUrl);
        const videos = videoData.items ?? [];
        const channelIds = [...new Set(videos.map(video => video.snippet?.channelId).filter((id): id is string => Boolean(id)))];

        let channels: YoutubeChannelResource[] = [];
        if (channelIds.length > 0) {
          const channelsUrl = new URL("https://www.googleapis.com/youtube/v3/channels");
          channelsUrl.search = new URLSearchParams({
            part: "snippet,brandingSettings",
            id: channelIds.join(","),
            key: env.YOUTUBE_API_KEY,
          }).toString();
          const channelData = await youtubeMetadata<{ items?: YoutubeChannelResource[] }>(channelsUrl);
          channels = channelData.items ?? [];
        }

        const channelsById = new Map(channels.map(channel => [channel.id, channel]));
        const videosById = new Map(videos.map(video => [video.id, video]));
        const results = uniqueVideoIds.map(videoId => {
          const video = videosById.get(videoId);
          if (!video) {
            return {
              videoId,
              available: false,
              rightsStatus: "not_assessed",
              reviewStatus: "human_review_required",
              reason: "Video was not returned by the YouTube Data API; it may be unavailable or inaccessible.",
            };
          }
          const channelId = video.snippet?.channelId ?? null;
          const channel = channelId ? channelsById.get(channelId) : undefined;
          return {
            videoId,
            available: true,
            videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
            title: video.snippet?.title ?? "",
            description: video.snippet?.description ?? "",
            publishedAt: video.snippet?.publishedAt ?? null,
            channel: {
              channelId,
              title: channel?.snippet?.title ?? video.snippet?.channelTitle ?? "",
              description: channel?.snippet?.description ?? channel?.brandingSettings?.channel?.description ?? "",
              customUrl: channel?.snippet?.customUrl ?? null,
              country: channel?.snippet?.country ?? channel?.brandingSettings?.channel?.country ?? null,
              brandingKeywords: channel?.brandingSettings?.channel?.keywords ?? null,
              metadataAvailable: Boolean(channel),
            },
            tags: video.snippet?.tags ?? [],
            categoryId: video.snippet?.categoryId ?? null,
            defaultLanguage: video.snippet?.defaultLanguage ?? null,
            defaultAudioLanguage: video.snippet?.defaultAudioLanguage ?? null,
            duration: video.contentDetails?.duration ?? null,
            public: video.status?.privacyStatus === "public",
            licenseMetadata: video.status?.license ?? "unavailable",
            embeddable: video.status?.embeddable ?? false,
            licensedContent: video.contentDetails?.licensedContent ?? null,
            licensedContentMeaning: video.contentDetails?.licensedContent === true
              ? "YouTube reports that the video contains content claimed by a content owner; investigate the claim and affected material."
              : video.contentDetails?.licensedContent === false
                ? "YouTube reports no content-owner claim flag for this video; this is not proof of ownership or absence of third-party rights."
                : "YouTube did not provide this field.",
            rightsStatus: "not_assessed",
            reviewStatus: "human_review_required",
          };
        });

        return result({
          requestedCount: videoIds.length,
          uniqueCount: uniqueVideoIds.length,
          returnedCount: videos.length,
          videos: results,
          evidenceLimits: [
            "Descriptions and channel metadata are uploader-supplied/public metadata and do not prove ownership.",
            "Creative Commons metadata does not prove the uploader controls every music, animation, character, image, or footage right.",
            "licensedContent is a content-owner claim signal, not a complete copyright or reuse-permission verdict.",
            "The API does not expose private business contact details or independently authenticate credits.",
          ],
          nextAction: "Human-review descriptions, credits, source provenance, and license terms. Keep rightsStatus not_assessed until sufficient evidence and permission are independently established.",
          note: "Metadata only. No video, audio, captions, or thumbnails were downloaded; nothing was rendered, uploaded, or published.",
        });
      } catch (error) {
        console.error("Public YouTube rights inspection failed:", error instanceof Error ? error.message : "unknown error");
        return {
          content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Public YouTube rights inspection failed." }],
          isError: true,
        };
      }
    },
  );
}

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

type IaMetadata = {
  metadata?: {
    identifier?: string;
    title?: string;
    creator?: string | string[];
    licenseurl?: string | string[];
    rights?: string;
    description?: string;
    date?: string;
    mediatype?: string;
  };
  d1?: string;
  server?: string;
  dir?: string;
  files?: Array<{
    name?: string;
    format?: string;
    size?: string;
    source?: string;
    private?: string | boolean;
    md5?: string;
    sha1?: string;
  }>;
};

const LICENSES = [
  { url: "https://creativecommons.org/licenses/by/4.0/", label: "CC BY 4.0", query: "by/4.0" },
  { url: "https://creativecommons.org/licenses/by-sa/4.0/", label: "CC BY-SA 4.0", query: "by-sa/4.0" },
  { url: "https://creativecommons.org/publicdomain/zero/1.0/", label: "CC0 1.0", query: "zero/1.0" },
] as const;
const MAX_SOURCE_BYTES = 500 * 1024 * 1024;
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".mpeg", ".mpg", ".m4v"]);

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}
function failure(error: unknown) {
  return { content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Internet Archive source lookup failed." }], isError: true };
}
function values(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}
function canonicalLicense(value: string): typeof LICENSES[number] | undefined {
  const normalized = value.trim().replace(/^http:\/\//i, "https://").replace(/\/$/, "").toLowerCase();
  return LICENSES.find(item => item.url.replace(/\/$/, "").toLowerCase() === normalized);
}
function publicVideoFiles(metadata: IaMetadata) {
  return (metadata.files ?? []).flatMap(file => {
    const name = file.name ?? "";
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
    const size = Number(file.size ?? 0);
    if (!VIDEO_EXTENSIONS.has(ext) || file.private === true || file.private === "true" || !Number.isSafeInteger(size) || size <= 0 || size > MAX_SOURCE_BYTES) return [];
    return [{ name, format: file.format ?? ext, sizeBytes: size, source: file.source ?? "unknown", md5: file.md5 ?? null, sha1: file.sha1 ?? null }];
  }).sort((a, b) => Number(b.source === "original") - Number(a.source === "original") || a.sizeBytes - b.sizeBytes);
}
async function fetchJson<T>(url: URL): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000), redirect: "error" });
  if (!response.ok) throw new Error(`Internet Archive returned HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}
function safeIdentifier(value: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(value)) throw new Error("Invalid Internet Archive item identifier.");
}
function sourceUrl(metadata: IaMetadata, identifier: string, fileName: string) {
  const host = metadata.d1 ?? metadata.server;
  const dir = metadata.dir;
  if (!host || !/^ia\d+\.us\.archive\.org$/i.test(host) || !dir || !/^\/[0-9]+\/items\/[a-zA-Z0-9._-]+$/.test(dir)) {
    throw new Error("Internet Archive did not return a safe direct media server location.");
  }
  if (!dir.endsWith(`/items/${identifier}`)) throw new Error("Internet Archive metadata directory does not match the requested item.");
  return new URL(`${dir}/${fileName.split("/").map(encodeURIComponent).join("/")}`, `https://${host}`).toString();
}
function attribution(metadata: IaMetadata, license: typeof LICENSES[number]) {
  const creator = values(metadata.metadata?.creator).join(", ") || "Creator not listed";
  const title = metadata.metadata?.title || metadata.metadata?.identifier || "Untitled";
  return `"${title}" by ${creator}, licensed under ${license.label}; source: https://archive.org/details/${metadata.metadata?.identifier ?? ""}; changes: clip selection, 9:16 crop and subtitles (if applied).`;
}

export function registerOpenVideoSourceTools(server: McpServer) {
  server.registerTool("search_openly_licensed_video_sources", {
    description: "Search Internet Archive public movie/video items with an explicitly reusable CC BY 4.0, CC BY-SA 4.0 or CC0 1.0 metadata license. Revalidates each candidate's item metadata and lists bounded direct video files. This is an authorized-source discovery route, not proof that uploader-owned music/footage/performers are cleared; human rights review remains mandatory. Does not download or render media.",
    inputSchema: {
      topic: z.string().trim().min(2).max(160),
      maxResults: z.number().int().min(1).max(15).default(8),
    },
  }, async ({ topic, maxResults }) => {
    try {
      const safeTopic = topic.replace(/[^\p{L}\p{N} -]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 8).join(" ");
      if (safeTopic.length < 2) throw new Error("Topic must contain searchable letters or numbers.");
      const licenses = await Promise.all(LICENSES.map(async license => {
        const query = new URL("https://archive.org/advancedsearch.php");
        query.search = new URLSearchParams({
          q: `mediatype:movies AND licenseurl:*\${license.query}* AND "${safeTopic}"`,
          "fl[]": "identifier",
          "fl[]": "title",
          "fl[]": "creator",
          "fl[]": "licenseurl",
          "fl[]": "downloads",
          rows: String(maxResults),
          page: "1",
          output: "json",
        }).toString();
        return fetchJson<{ response?: { docs?: Array<{ identifier?: string }> } }>(query);
      }));
      const identifiers = [...new Set(licenses.flatMap(value => value.response?.docs ?? []).map(item => item.identifier).filter((value): value is string => Boolean(value)))].slice(0, maxResults * 3);
      const candidates = await Promise.all(identifiers.map(async identifier => {
        try {
          safeIdentifier(identifier);
          const metadata = await fetchJson<IaMetadata>(new URL(`https://archive.org/metadata/${encodeURIComponent(identifier)}`));
          const license = values(metadata.metadata?.licenseurl).map(canonicalLicense).find(Boolean);
          if (!license || metadata.metadata?.mediatype !== "movies" || metadata.metadata?.identifier !== identifier) return null;
          const files = publicVideoFiles(metadata);
          if (!files.length) return null;
          return {
            identifier,
            title: metadata.metadata?.title ?? identifier,
            creator: values(metadata.metadata?.creator),
            license: license.label,
            licenseUrl: license.url,
            rightsStatement: metadata.metadata?.rights ?? null,
            date: metadata.metadata?.date ?? null,
            downloads: null,
            itemUrl: `https://archive.org/details/${identifier}`,
            files: files.slice(0, 3),
            attributionTemplate: attribution(metadata, license),
            rightsStatus: "metadata_verified_human_review_required",
          };
        } catch {
          return null;
        }
      }));
      const videos = candidates.filter((item): item is NonNullable<typeof item> => item !== null).slice(0, maxResults);
      return result({
        topic,
        source: "Internet Archive",
        resultCount: videos.length,
        videos,
        note: "Only CC BY 4.0, CC BY-SA 4.0 and CC0 1.0 metadata are included; non-commercial and no-derivatives licenses are excluded. Metadata can be inaccurate or incomplete. Inspect the item page and the actual audio/visual contents before editing. No media was downloaded, rendered, uploaded or published.",
        nextAction: "Call resolve_open_video_source with an identifier and exact file name to re-fetch its current license and direct media URL. Then complete the separate audio, visual, attribution and human-review checks before private rendering.",
      });
    } catch (error) {
      return failure(error);
    }
  });

  server.registerTool("resolve_open_video_source", {
    description: "Revalidate a public Internet Archive item's exact CC BY 4.0, CC BY-SA 4.0 or CC0 1.0 license and return a direct HTTPS media URL for a listed public video file up to 500 MB. Does not download the file. The direct URL can be used only after human review and rights attestations; uploader metadata alone does not prove third-party content rights.",
    inputSchema: {
      identifier: z.string().trim().min(1).max(100),
      fileName: z.string().trim().min(1).max(240),
    },
  }, async ({ identifier, fileName }) => {
    try {
      safeIdentifier(identifier);
      if (fileName.includes("..") || fileName.startsWith("/") || fileName.includes("\\")) throw new Error("Invalid source file name.");
      const metadata = await fetchJson<IaMetadata>(new URL(`https://archive.org/metadata/${encodeURIComponent(identifier)}`));
      const license = values(metadata.metadata?.licenseurl).map(canonicalLicense).find(Boolean);
      if (metadata.metadata?.identifier !== identifier || metadata.metadata?.mediatype !== "movies" || !license) {
        throw new Error("Item is unavailable or its current metadata does not show an accepted reusable license. Source rejected.");
      }
      const file = publicVideoFiles(metadata).find(item => item.name === fileName);
      if (!file) throw new Error("Requested file is not a public video file within the 500 MB limit.");
      return result({
        identifier,
        title: metadata.metadata?.title ?? identifier,
        creator: values(metadata.metadata?.creator),
        license: license.label,
        licenseUrl: license.url,
        itemUrl: `https://archive.org/details/${identifier}`,
        sourceVideoUrl: sourceUrl(metadata, identifier, fileName),
        file,
        attributionTemplate: attribution(metadata, license),
        rightsStatus: "metadata_verified_human_review_required",
        requiredChecks: ["Inspect the full item and selected file", "Confirm music, voices, animation, footage and performers are covered by the listed license or separately cleared", "Confirm attribution and ShareAlike obligations where applicable", "Human review before rendering"],
        note: "Direct file URL resolved from current Internet Archive metadata. This tool does not fetch the media body or independently verify the uploader's authority to license third-party content.",
      });
    } catch (error) {
      return failure(error);
    }
  });
}

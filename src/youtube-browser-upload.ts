import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Props } from "./utils.ts";
import { decryptToken, encryptToken, getValidGoogleAccessToken } from "./utils.ts";

type UploadEnv = Env;
type Portal = { userId: string; title: string; description: string; tags: string[]; uploadId?: string; completed?: { videoId: string; privacyStatus: string | null } };
type Session = { userId: string; portalToken: string; sessionUriEncrypted: string; totalBytes: number; contentType: string; nextOffset: number };
const PORTAL_TTL = 1800;
const SESSION_TTL = 86400;
const MAX_VIDEO_BYTES = 256 * 1024 * 1024 * 1024;
const CHUNK_BYTES = 8 * 1024 * 1024;
const MIME_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const BROWSER_UPLOAD_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
const pKey = (token: string) => "youtube:browser-portal:" + token;
const sKey = (token: string, id: string) => "youtube:browser-session:" + token + ":" + id;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
function newToken() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join(""); }
export function getBrowserUploadOffset(range: string | null, total: number) {
  if (!range) return 0;
  const m = /^bytes=0-(\d+)$/.exec(range);
  if (!m) throw new Error("Invalid YouTube upload range.");
  const n = Number(m[1]) + 1;
  if (!Number.isSafeInteger(n) || n > total) throw new Error("Invalid YouTube upload offset.");
  return n;
}
async function getPortal(env: UploadEnv, token: string): Promise<Portal> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid upload link.");
  const raw = await env.OAUTH_KV.get(pKey(token));
  if (!raw) throw new Error("Upload link expired. Create a new one in Claude.");
  return JSON.parse(raw) as Portal;
}
async function getSession(env: UploadEnv, token: string, id: string): Promise<Session> {
  const raw = await env.OAUTH_KV.get(sKey(token, id));
  if (!raw) throw new Error("Upload session expired.");
  const value = JSON.parse(raw) as Session;
  if (value.portalToken !== token) throw new Error("Upload session mismatch.");
  return value;
}

export function registerBrowserYoutubeUploadTools(server: McpServer, authProps: Props | undefined, env: UploadEnv) {
  server.registerTool("create_browser_video_upload", {
    description: "Create a secure one-time browser upload link for a local video. Open the link, choose the video from your phone/computer and press Upload. The browser streams the file directly to YouTube in automatic resumable chunks; no Base64 copying. Visibility is always PRIVATE. Link expires in 30 minutes and supports one video.",
    inputSchema: {
      title: z.string().trim().min(1).max(100),
      description: z.string().max(5000).optional(),
      tags: z.array(z.string().trim().min(1).max(100)).max(50).optional()
    }
  }, async ({ title, description, tags }) => {
    try {
      if (!authProps?.userId) throw new Error("Connect your YouTube channel first.");
      const token = newToken();
      const portal: Portal = { userId: authProps.userId, title, description: description || "", tags: tags || [] };
      await env.OAUTH_KV.put(pKey(token), JSON.stringify(portal), { expirationTtl: PORTAL_TTL });
      const base = "https://youtube-mcp-server-bharat.klassyfic.workers.dev";
      return { content: [{ type: "text" as const, text: JSON.stringify({ uploadUrl: base + "/upload/" + token, expiresInMinutes: 30, privacyStatus: "private", instructions: "Open this link in Safari or Chrome, select the video, and press Upload. No Base64 copying is needed." }, null, 2) }] };
    } catch (error) {
      console.error("Browser upload link creation failed:", error);
      return { content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Could not create upload link." }], isError: true };
    }
  });
}

export function renderBrowserUploadPage(token: string) {
  const html = [
    "<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>",
    "<meta name='referrer' content='no-referrer'><title>Private YouTube upload</title>",
    "<style>body{font:16px system-ui;max-width:620px;margin:32px auto;padding:0 18px;color:#172033;background:#f7f8fa}main{background:white;border:1px solid #e2e6ed;border-radius:16px;padding:24px}h1{font-size:24px}.note{background:#eef6ff;padding:12px;border-radius:8px}input,button{font:inherit;width:100%;box-sizing:border-box;margin:12px 0;padding:13px}button{background:#155eef;color:white;border:0;border-radius:8px;font-weight:650}button:disabled{opacity:.5}progress{width:100%;height:18px}#status{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body>",
    "<main><h1>Upload video privately</h1><p class='note'>This secure link uploads to your connected YouTube channel. Visibility is fixed to <b>Private</b>. Link expires in 30 minutes.</p>",
    "<label for='video'>Choose one video (MP4, MOV or WebM)</label><input id='video' type='file' accept='video/mp4,video/quicktime,video/webm'><button id='go' disabled>Upload privately</button><progress id='progress' max='100' value='0'></progress><p id='status'>Choose a video to begin.</p></main>",
    "<script>const root='/upload/" + token + "',chunkSize=" + CHUNK_BYTES + ";const fi=document.getElementById('video'),btn=document.getElementById('go'),st=document.getElementById('status'),pg=document.getElementById('progress');",
    "fi.onchange=()=>{btn.disabled=!fi.files.length;st.textContent=fi.files[0]?.name||'Choose a video';pg.value=0};",
    "async function read(r){const d=await r.json().catch(()=>({error:'Unexpected server response'}));if(!r.ok)throw Error(d.error||'Upload failed');return d};",
    "btn.onclick=async()=>{const f=fi.files[0];if(!f)return;const type=f.type||'video/mp4';if(!['video/mp4','video/quicktime','video/webm'].includes(type)){st.textContent='Unsupported video format';return}btn.disabled=true;fi.disabled=true;try{const s=await read(await fetch(root+'/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({size:f.size,contentType:type})}));let off=s.nextOffset,id=s.uploadId;while(off<f.size){const end=Math.min(off+chunkSize,f.size);let d;try{d=await read(await fetch(root+'/chunk/'+id,{method:'PUT',headers:{'Content-Type':'application/octet-stream','Content-Range':'bytes '+off+'-'+(end-1)+'/'+f.size},body:f.slice(off,end)}))}catch(e){const q=await read(await fetch(root+'/status/'+id));if(q.complete){d=q}else if(Number.isInteger(q.nextOffset)){off=q.nextOffset;continue}else throw e}if(d.complete){pg.value=100;st.textContent='Upload complete. Visibility: PRIVATE. Video: '+d.videoUrl;return}off=d.nextOffset;pg.value=Math.floor(off/f.size*100);st.textContent='Uploading '+f.name+' — '+pg.value+'%'}st.textContent='Upload finished; checking status…'}catch(e){st.textContent='Upload paused: '+e.message;btn.disabled=false;fi.disabled=false}};</script></body></html>"
  ];
  return html.join("");
}

export async function handleBrowserYoutubeUploadRequest(request: Request, env: UploadEnv): Promise<Response> {
  const url = new URL(request.url);
  const match = /^\/upload\/([a-f0-9]{64})(?:\/(start|chunk|status)(?:\/([0-9a-f-]{36}))?)?$/.exec(url.pathname);
  if (!match) return new Response("Not found", { status: 404 });
  const token = match[1], action = match[2], id = match[3];
  try {
    const portal = await getPortal(env, token);
    if (!action && request.method === "GET") return new Response(renderBrowserUploadPage(token), { headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": BROWSER_UPLOAD_CSP
    } });
    if (action === "start" && request.method === "POST") {
      if (portal.uploadId || portal.completed) return json({ error: "This one-time link has already been used." }, 409);
      const input = await request.json() as { size?: number; contentType?: string };
      if (typeof input.size !== "number" || !Number.isSafeInteger(input.size) || !input.size || input.size < 1 || input.size > MAX_VIDEO_BYTES) return json({ error: "Invalid video size." }, 400);
      if (!MIME_TYPES.includes(input.contentType as typeof MIME_TYPES[number])) return json({ error: "Only MP4, MOV and WebM are supported." }, 400);
      const accessToken = await getValidGoogleAccessToken(portal.userId, env);
      const response = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
        method: "POST", headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": input.contentType!, "X-Upload-Content-Length": String(input.size) },
        body: JSON.stringify({ snippet: { title: portal.title, description: portal.description, ...(portal.tags.length ? { tags: portal.tags } : {}) }, status: { privacyStatus: "private" } })
      });
      if (!response.ok) return json({ error: "YouTube could not start upload (HTTP " + response.status + "). Check channel permissions and quota." }, 502);
      const uri = response.headers.get("Location");
      if (!uri || !uri.startsWith("https://www.googleapis.com/upload/youtube/")) return json({ error: "YouTube returned an invalid upload session." }, 502);
      const uploadId = crypto.randomUUID();
      const session: Session = { userId: portal.userId, portalToken: token, sessionUriEncrypted: await encryptToken(uri, env.TOKEN_ENCRYPTION_KEY), totalBytes: input.size!, contentType: input.contentType!, nextOffset: 0 };
      portal.uploadId = uploadId;
      await env.OAUTH_KV.put(pKey(token), JSON.stringify(portal), { expirationTtl: SESSION_TTL });
      await env.OAUTH_KV.put(sKey(token, uploadId), JSON.stringify(session), { expirationTtl: SESSION_TTL });
      return json({ uploadId, nextOffset: 0, chunkSizeBytes: CHUNK_BYTES });
    }
    if (!id || (action !== "chunk" && action !== "status")) return json({ error: "Not found." }, 404);
    const session = await getSession(env, token, id);
    if (session.userId !== portal.userId) return json({ error: "Account mismatch." }, 403);
    const accessToken = await getValidGoogleAccessToken(session.userId, env);
    const uri = await decryptToken(session.sessionUriEncrypted, env.TOKEN_ENCRYPTION_KEY);
    if (action === "status" && request.method === "GET") {
      const response = await fetch(uri, { method: "PUT", headers: { Authorization: "Bearer " + accessToken, "Content-Length": "0", "Content-Range": "bytes */" + session.totalBytes } });
      if (response.status === 308) {
        session.nextOffset = getBrowserUploadOffset(response.headers.get("Range"), session.totalBytes);
        await env.OAUTH_KV.put(sKey(token, id), JSON.stringify(session), { expirationTtl: SESSION_TTL });
        return json({ complete: false, nextOffset: session.nextOffset });
      }
      if (response.status === 200 || response.status === 201) {
        const video = await response.json() as { id?: string; status?: { privacyStatus?: string } };
        if (!video.id) return json({ error: "YouTube returned no video ID." }, 502);
        portal.completed = { videoId: video.id, privacyStatus: video.status?.privacyStatus ?? null };
        await env.OAUTH_KV.put(pKey(token), JSON.stringify(portal), { expirationTtl: SESSION_TTL });
        return json({ complete: true, videoId: video.id, videoUrl: "https://www.youtube.com/watch?v=" + video.id, privacyStatus: portal.completed.privacyStatus });
      }
      return json({ error: "YouTube status check failed (HTTP " + response.status + ")." }, 502);
    }
    if (action === "chunk" && request.method === "PUT") {
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(request.headers.get("Content-Range") || "");
      if (!m) return json({ error: "A valid Content-Range header is required." }, 400);
      const start = Number(m[1]), end = Number(m[2]), total = Number(m[3]);
      if (total !== session.totalBytes || start !== session.nextOffset || end < start || end >= total) return json({ error: "Unexpected upload offset; expected byte " + session.nextOffset + "." }, 409);
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length !== end - start + 1 || bytes.length > CHUNK_BYTES || (end + 1 < total && bytes.length % (256 * 1024) !== 0)) return json({ error: "Invalid chunk size. Use chunks up to 8 MiB, in 256 KiB multiples." }, 400);
      const response = await fetch(uri, { method: "PUT", headers: { Authorization: "Bearer " + accessToken, "Content-Type": session.contentType, "Content-Length": String(bytes.length), "Content-Range": "bytes " + start + "-" + end + "/" + total }, body: bytes });
      if (response.status === 308) {
        session.nextOffset = getBrowserUploadOffset(response.headers.get("Range"), session.totalBytes);
        await env.OAUTH_KV.put(sKey(token, id), JSON.stringify(session), { expirationTtl: SESSION_TTL });
        return json({ complete: false, nextOffset: session.nextOffset, totalBytes: session.totalBytes });
      }
      if (response.status === 200 || response.status === 201) {
        const video = await response.json() as { id?: string; status?: { privacyStatus?: string } };
        if (!video.id) return json({ error: "YouTube returned no video ID." }, 502);
        portal.completed = { videoId: video.id, privacyStatus: video.status?.privacyStatus ?? null };
        await env.OAUTH_KV.put(pKey(token), JSON.stringify(portal), { expirationTtl: SESSION_TTL });
        return json({ complete: true, videoId: video.id, videoUrl: "https://www.youtube.com/watch?v=" + video.id, privacyStatus: portal.completed.privacyStatus });
      }
      return json({ error: "YouTube rejected chunk (HTTP " + response.status + ")." }, 502);
    }
    return json({ error: "Method not allowed." }, 405);
  } catch (error) {
    console.error("Browser upload request failed:", error);
    return json({ error: error instanceof Error ? error.message : "Browser upload failed." }, 400);
  }
}

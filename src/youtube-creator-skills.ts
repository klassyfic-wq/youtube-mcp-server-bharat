import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Props } from "./utils.ts";

const WORDS = (value: string) => value.toLowerCase().match(/[a-z0-9'%$.]+/g) ?? [];
const STOP = new Set(["the","a","an","of","for","to","in","on","and","or","is","are","with","your","you","my","i","this","that","it","how","what","why"]);
const VAGUE = new Set(["amazing","incredible","insane","crazy","huge","massive","ultimate","best","powerful","secret","revolutionary","perfect","everything"]);
const FILLER = new Set(["basically","actually","literally","just","really","very","so","like","guys","hey","welcome","today","video","subscribe","channel"]);

export function scoreYoutubeHook(hook: string) {
  const words = WORDS(hook);
  const specificity = Math.max(0, Math.min(100, 34 + (hook.match(/\b\d[\d,.]*\s?(%|k|m|x|s|h)?\b/gi)?.length ?? 0) * 22 - words.filter(w => VAGUE.has(w)).length * 16 - words.filter(w => FILLER.has(w)).length * 5));
  const address = Math.min(100, 26 + (hook.match(/\b(you|your|you're|yourself)\b/gi)?.length ?? 0) * 20 + (/\b(you|your|you're|yourself)\b/i.test(hook.split(/\s+/).slice(0,6).join(" ")) ? 30 : 0));
  const stakes = Math.min(100, 22 + (hook.match(/\b(lose|lost|wasting|waste|quit|fail|broke|cost|risk|before|stop|never|die|dead)\b/gi)?.length ?? 0) * 26 + (/\b\d/.test(hook) ? 14 : 0));
  const curiosity = Math.min(100, 24 + (hook.match(/\b(why|how|what|which|until|before|but|nobody|almost|except|reason|actually)\b/gi)?.length ?? 0) * 17 + (hook.trim().endsWith("?") ? 18 : 0) - (/\b(because|so that|which means)\b/i.test(hook) ? 18 : 0));
  const brevity = words.length === 0 ? 0 : words.length >= 9 && words.length <= 24 ? 100 : words.length < 9 ? Math.max(30,100-(9-words.length)*11) : Math.max(10,100-(words.length-24)*7);
  const properties = { specificity, audienceAddress: address, stakes, curiosity, brevity };
  const values = Object.values(properties);
  const score = Math.round(0.6 * (values.reduce((a,b)=>a+b,0)/values.length) + 0.4 * Math.min(...values));
  return { hook: hook.trim(), score, band: score >= 72 ? "strong" : score >= 55 ? "workable" : "weak", properties, note: "Heuristic only; not a predictor of views or virality." };
}

export function lintYoutubePackaging(title: string, thumbnailText = "") {
  const titleWords = WORDS(title).filter(w => !STOP.has(w));
  const thumbWords = WORDS(thumbnailText).filter(w => !STOP.has(w));
  const duplicateWords = [...new Set(titleWords.filter(w => thumbWords.includes(w)))];
  const issues: string[] = [];
  if (title.trim().length > 100) issues.push("Title exceeds YouTube's 100-character limit.");
  if (title.trim().length > 60) issues.push("Title may truncate in desktop search.");
  if (title.trim().length > 40) issues.push("Title may truncate in mobile feeds.");
  if (duplicateWords.length) issues.push("Thumbnail repeats title words: " + duplicateWords.join(", "));
  if (thumbWords.length > 3) issues.push("Thumbnail text exceeds the recommended three-word limit.");
  if (titleWords.some(w => VAGUE.has(w))) issues.push("Title contains vague hype wording; prefer a specific promise.");
  return { title: title.trim(), thumbnailText: thumbnailText.trim(), characterCount: title.trim().length, duplicateWords, issues, valid: !issues.some(x => x.includes("100-character")) };
}

export function rankYoutubeOutliers(videos: Array<{channel:string;title:string;views:number;url?:string}>, minMultiple = 1.5) {
  const grouped = new Map<string, typeof videos>();
  for (const video of videos) grouped.set(video.channel, [...(grouped.get(video.channel) ?? []), video]);
  const outliers: Array<{channel:string;title:string;views:number;channelMedian:number;multiple:number;url?:string}> = [];
  const skipped: Array<{channel:string;videoCount:number}> = [];
  for (const [channel, rows] of grouped) {
    if (rows.length < 4) { skipped.push({channel, videoCount: rows.length}); continue; }
    const sorted = rows.map(v=>v.views).sort((a,b)=>a-b);
    const mid = Math.floor(sorted.length/2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
    if (median <= 0) continue;
    for (const row of rows) {
      const multiple = Math.round((row.views/median)*100)/100;
      if (multiple >= minMultiple) outliers.push({channel, title:row.title, views:row.views, channelMedian:median, multiple, ...(row.url ? {url:row.url} : {})});
    }
  }
  outliers.sort((a,b)=>b.multiple-a.multiple);
  return { outliers: outliers.slice(0,50), skippedChannels: skipped, note: "Uses only caller-supplied public video metadata. No scraping, login, or OAuth access. Outlier correlation does not prove why a video performed well." };
}

export function validateYoutubeChapters(chapters: Array<{seconds:number;title:string}>, durationSeconds: number) {
  const issues: string[] = [];
  const sorted = [...chapters].sort((a,b)=>a.seconds-b.seconds);
  if (sorted.length < 3) issues.push("YouTube chapters require at least three entries.");
  if (sorted[0]?.seconds !== 0) issues.push("The first chapter must start at 00:00.");
  for (let i=0;i<sorted.length;i++) {
    if (sorted[i].seconds < 0 || sorted[i].seconds >= durationSeconds) issues.push(`Chapter ${i+1} starts outside the video duration.`);
    if (i>0 && sorted[i].seconds - sorted[i-1].seconds < 10) issues.push(`Chapter ${i+1} is less than 10 seconds after the previous chapter.`);
    if (!sorted[i].title.trim()) issues.push(`Chapter ${i+1} needs a title.`);
  }
  return { valid: issues.length === 0, chapters: sorted.map(c=>({timestamp:formatTimestamp(c.seconds),seconds:c.seconds,title:c.title.trim()})), issues };
}

function formatTimestamp(seconds:number) {
  const s=Math.floor(seconds), h=Math.floor(s/3600), m=Math.floor((s%3600)/60), rem=s%60;
  return h ? `${h}:${String(m).padStart(2,"0")}:${String(rem).padStart(2,"0")}` : `${m}:${String(rem).padStart(2,"0")}`;
}

function response(value: unknown) { return { content: [{type:"text" as const, text:JSON.stringify(value,null,2)}] }; }

export function registerYoutubeCreatorSkillTools(server: McpServer, authProps: Props | undefined) {
  const authorized = () => { if (!authProps?.userId) throw new Error("Authentication required."); };
  server.registerTool("score_youtube_hook", {
    description: "Score a proposed YouTube opening hook using a transparent heuristic. Does not access channel data or predict virality.",
    inputSchema: { hook: z.string().trim().min(1).max(1000) },
  }, async ({hook}) => { try { authorized(); return response(scoreYoutubeHook(hook)); } catch(e) { return {content:[{type:"text" as const,text:e instanceof Error?e.message:"Request failed."}],isError:true}; }});
  server.registerTool("lint_youtube_packaging", {
    description: "Check a YouTube title and thumbnail text pairing for length, duplication, and vague wording. Pure local analysis; no channel access.",
    inputSchema: { title:z.string().trim().min(1).max(500), thumbnailText:z.string().max(300).optional() },
  }, async ({title,thumbnailText}) => { try { authorized(); return response(lintYoutubePackaging(title,thumbnailText)); } catch(e) { return {content:[{type:"text" as const,text:e instanceof Error?e.message:"Request failed."}],isError:true}; }});
  server.registerTool("rank_youtube_viral_outliers", {
    description: "Rank caller-supplied public YouTube video metadata against each channel's own median. Requires at least four videos per channel. No scraping, login, OAuth, or external network access.",
    inputSchema: { videos:z.array(z.object({channel:z.string().trim().min(1).max(200),title:z.string().trim().min(1).max(500),views:z.number().int().nonnegative(),url:z.string().url().optional()})).min(1).max(500), minMultiple:z.number().min(1).max(100).optional() },
  }, async ({videos,minMultiple}) => { try { authorized(); return response(rankYoutubeOutliers(videos,minMultiple)); } catch(e) { return {content:[{type:"text" as const,text:e instanceof Error?e.message:"Request failed."}],isError:true}; }});
  server.registerTool("validate_youtube_chapters", {
    description: "Validate a proposed YouTube chapter list against minimum count, 00:00 start, 10-second spacing, and video duration. Pure local analysis.",
    inputSchema: { chapters:z.array(z.object({seconds:z.number().int().nonnegative(),title:z.string().trim().max(120)})).min(1).max(100), durationSeconds:z.number().int().positive().max(86400) },
  }, async ({chapters,durationSeconds}) => { try { authorized(); return response(validateYoutubeChapters(chapters,durationSeconds)); } catch(e) { return {content:[{type:"text" as const,text:e instanceof Error?e.message:"Request failed."}],isError:true}; }});
}

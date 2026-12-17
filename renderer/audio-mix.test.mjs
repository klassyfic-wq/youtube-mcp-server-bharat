import test from "node:test";
import assert from "node:assert/strict";
import { mixDialogueTracks } from "./audio-mix.mjs";

test("rejects non-canonical Base64 before writing speaker audio",async()=>{
 await assert.rejects(()=>mixDialogueTracks({tracks:[{audioBase64:"SGVsbG8",mimeType:"audio/mpeg"}]}),/canonical Base64/);
});

test("rejects MIME types that do not match actual speaker audio bytes",async()=>{
 const encoded=Buffer.from("not an mp3 file").toString("base64");
 await assert.rejects(()=>mixDialogueTracks({tracks:[{audioBase64:encoded,mimeType:"audio/mpeg"}]}),/MIME type does not match/);
});

test("rejects invalid speaker start offsets before invoking FFmpeg",async()=>{
 const encoded=Buffer.from("not an mp3 file").toString("base64");
 await assert.rejects(()=>mixDialogueTracks({tracks:[{audioBase64:encoded,mimeType:"audio/mpeg",startSeconds:31}]}),/startSeconds/);
});

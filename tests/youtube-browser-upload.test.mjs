import test from "node:test";
import assert from "node:assert/strict";
import { BROWSER_UPLOAD_CSP, getBrowserUploadOffset, renderBrowserUploadPage } from "../src/youtube-browser-upload.ts";

test("browser upload page lets the user select a local video and transfers it in automatic chunks", () => {
  const html = renderBrowserUploadPage("a".repeat(64));
  assert.match(html, /type='file'/);
  assert.match(html, /Upload privately/);
  assert.match(html, /Visibility is fixed/i);
  assert.match(html, /Content-Range/);
  assert.match(html, /chunkSize/);
  assert.doesNotMatch(html, /Base64/);
});

test("browser upload page contains the opaque portal token only in its same-origin path", () => {
  const token = "b".repeat(64);
  const html = renderBrowserUploadPage(token);
  assert.ok(html.includes("/upload/" + token));
  assert.match(BROWSER_UPLOAD_CSP, /connect-src 'self'/);
  assert.match(html, /no-referrer/);
});

test("browser upload offset converts inclusive YouTube range to next byte", () => {
  assert.equal(getBrowserUploadOffset("bytes=0-8388607", 20_000_000), 8_388_608);
});

test("browser upload offset treats absent range as zero", () => {
  assert.equal(getBrowserUploadOffset(null, 20_000_000), 0);
});

test("browser upload offset rejects malformed and out-of-range values", () => {
  assert.throws(() => getBrowserUploadOffset("bytes=1-10", 100), /Invalid YouTube upload range/);
  assert.throws(() => getBrowserUploadOffset("bytes=0-100", 100), /Invalid YouTube upload offset/);
});

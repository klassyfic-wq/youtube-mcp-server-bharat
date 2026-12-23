const SUPPORTED_RATIOS = new Set(["16:9", "9:16", "1:1"]);
const SUPPORTED_RESOLUTIONS = new Set(["1080p", "720p"]);
const SUPPORTED_FRAME_RATES = new Set([24, 30]);
const SUPPORTED_RUNTIMES = new Set(["ffmpeg", "hyperframes"]);
const SUPPORTED_TRANSITIONS = new Set(["cut", "fade", "dissolve", "slide"]);

export function resolveRenderConfig(manifest = {}) {
  const aspectRatio = manifest.aspectRatio ?? "16:9";
  const outputResolution = manifest.outputResolution ?? "1080p";
  const frameRate = manifest.frameRate ?? 24;
  const requestedRuntime = manifest.renderRuntime ?? "ffmpeg";
  const transitionStyle = manifest.transitionStyle ?? "cut";
  if (!SUPPORTED_RATIOS.has(aspectRatio)) throw new Error("aspectRatio must be 16:9, 9:16 or 1:1.");
  if (!SUPPORTED_RESOLUTIONS.has(outputResolution)) throw new Error("outputResolution must be 1080p or 720p.");
  if (!SUPPORTED_FRAME_RATES.has(frameRate)) throw new Error("frameRate must be 24 or 30.");
  if (!SUPPORTED_RUNTIMES.has(requestedRuntime)) throw new Error("renderRuntime must be ffmpeg or hyperframes.");
  if (!SUPPORTED_TRANSITIONS.has(transitionStyle)) throw new Error("transitionStyle is unsupported.");
  const shortEdge = outputResolution === "720p" ? 720 : 1080;
  const width = aspectRatio === "9:16" ? shortEdge : aspectRatio === "1:1" ? shortEdge : Math.round(shortEdge * 16 / 9);
  const height = aspectRatio === "9:16" ? Math.round(shortEdge * 16 / 9) : shortEdge;
  // The HyperFrames composition helper currently supports sequential cuts only.
  // Use FFmpeg when the user asks for an actual transition rather than silently dropping it.
  const renderRuntime = requestedRuntime === "hyperframes" && transitionStyle !== "cut" ? "ffmpeg" : requestedRuntime;
  return { aspectRatio, outputResolution, frameRate, requestedRuntime, renderRuntime, transitionStyle, width, height, fps: frameRate };
}

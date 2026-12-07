import path from "node:path";

export function resolveGoogleFlowAssetPath({ dataDir, jobId, sceneNumber, assetPath }) {
  if (typeof dataDir !== "string" || !dataDir || !/^[0-9a-f-]{36}$/i.test(jobId) || !Number.isInteger(sceneNumber) || sceneNumber < 1) {
    throw new Error("Invalid Google Flow asset identity.");
  }
  const expected = "google-flow-imports/" + jobId + "/scene-" + sceneNumber + ".mp4";
  if (assetPath !== expected) throw new Error("Google Flow asset path does not match the requested job and scene.");
  const root = path.resolve(dataDir);
  const resolved = path.resolve(root, assetPath);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Google Flow asset path escaped the media directory.");
  return resolved;
}

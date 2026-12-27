const clipCode = (value: unknown): string | undefined =>
  typeof value === "string" && /^[\\w.-]{1,64}$/.test(value) ? value : undefined;

/** Keep useful Google API diagnostics while removing credentials and personal identifiers. */
export function sanitizeGoogleErrorMessage(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/https?:\\/\\/\\S+/gi, "[url]")
    .replace(/[\\w.+-]+@[\\w-]+\\.[\\w.-]+/g, "[email]")
    .replace(/Bearer\\s+\\S+/gi, "Bearer [redacted]")
    .replace(/(?:ya29\\.|1\\/\\/)[A-Za-z0-9._/-]+/g, "[token]")
    .replace(/\\beyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\b/g, "[token]")
    .replace(/\\b[A-Fa-f0-9]{32,}\\b/g, "[id]")
    .replace(/\\b[A-Za-z0-9_-]{40,}\\b/g, "[id]")
    .replace(/\\b\\d{6,}\\b/g, "[number]")
    .slice(0, 300);
}

/**
 * Log only an allow-listed subset of a Google API error response.
 * Reads a clone so callers retain the original response body.
 * This helper must never affect the API operation if diagnostics fail.
 */
export async function logGoogleApiError(operation: string, response: Response): Promise<void> {
  let parsedError: Record<string, unknown> | undefined;
  let body: "ok" | "empty" | "malformed" | "unreadable" = "ok";

  try {
    const text = await response.clone().text();
    if (!text.trim()) {
      body = "empty";
    } else {
      try {
        const parsed = JSON.parse(text) as { error?: unknown };
        if (parsed.error && typeof parsed.error === "object" && !Array.isArray(parsed.error)) {
          parsedError = parsed.error as Record<string, unknown>;
        } else {
          body = "malformed";
        }
      } catch {
        body = "malformed";
      }
    }
  } catch {
    body = "unreadable";
  }

  const errors = parsedError?.errors;
  console.error(JSON.stringify({
    event: "google_api_error",
    operation: clipCode(operation) ?? "unknown",
    status: response.status,
    body,
    code: typeof parsedError?.code === "number" ? parsedError.code : undefined,
    errors: Array.isArray(errors)
      ? errors.slice(0, 5).map((entry) => {
          const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
          return { reason: clipCode(item.reason), domain: clipCode(item.domain) };
        })
      : undefined,
    message: sanitizeGoogleErrorMessage(parsedError?.message),
  }));
}

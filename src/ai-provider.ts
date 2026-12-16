export type AiProviderEnv = {
  AI_FREE_API_URL?: string;
  AI_FREE_API_KEY?: string;
  AI_FREE_MODEL?: string;
  AI_PAID_API_URL?: string;
  AI_PAID_API_KEY?: string;
  AI_PAID_MODEL?: string;
  AI_PAID_FALLBACK_ENABLED?: string;
  AI_PAID_INPUT_USD_PER_1M?: string;
  AI_PAID_OUTPUT_USD_PER_1M?: string;
  AI_PAID_MAX_REQUEST_USD?: string;
};

export type ChatContentPart = string | { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };
export type ChatMessage = { role: "system" | "user"; content: string | ChatContentPart[] };

type ProviderConfig = {
  name: "free" | "paid";
  url: string;
  key: string;
  model: string;
};

export type AiCallResult = {
  value: unknown;
  provider: "free" | "paid";
  model: string;
  estimatedMaxCostUsd: number | null;
};

function providerUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("AI provider URL must be a valid HTTPS endpoint.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("AI provider URL must use HTTPS and contain no embedded credentials or fragment.");
  }
  return url;
}

function readProvider(env: AiProviderEnv, name: "free" | "paid"): ProviderConfig | null {
  const prefix = name === "free" ? "AI_FREE" : "AI_PAID";
  const url = env[`${prefix}_API_URL`];
  const key = env[`${prefix}_API_KEY`];
  const model = env[`${prefix}_MODEL`];
  if (!url && !key && !model) return null;
  if (!url || !key || !model) {
    throw new Error(`${prefix} provider requires URL, API key, and model configuration.`);
  }
  return { name, url, key, model };
}

function paidRequestCeiling(env: AiProviderEnv, inputBytes: number, maxOutputTokens: number): number {
  const inputRate = Number(env.AI_PAID_INPUT_USD_PER_1M);
  const outputRate = Number(env.AI_PAID_OUTPUT_USD_PER_1M);
  const ceiling = Number(env.AI_PAID_MAX_REQUEST_USD);
  if (![inputRate, outputRate, ceiling].every(Number.isFinite) ||
      inputRate < 0 || outputRate < 0 || ceiling <= 0) {
    throw new Error("Paid fallback blocked: configure positive AI_PAID_MAX_REQUEST_USD and non-negative per-million input/output rates.");
  }
  // Conservative byte-level upper bound plus the full output-token allowance.
  const estimatedInputTokens = Math.ceil(inputBytes);
  const estimated = (estimatedInputTokens * inputRate + maxOutputTokens * outputRate) / 1_000_000;
  if (estimated > ceiling) {
    throw new Error(`Paid fallback blocked: estimated maximum request cost $${estimated.toFixed(6)} exceeds the configured $${ceiling.toFixed(6)} cap.`);
  }
  return estimated;
}

async function invoke(config: ProviderConfig, messages: ChatMessage[], temperature: number, maxOutputTokens: number): Promise<unknown> {
  const endpoint = providerUrl(config.url);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      temperature,
      max_tokens: maxOutputTokens,
      response_format: { type: "json_object" },
      messages,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    throw new Error(`AI provider ${config.name} returned HTTP ${response.status}.`);
  }
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string | null } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("AI provider returned no message content.");
  try {
    return JSON.parse(content);
  } catch {
    throw new Error("AI provider response was not valid JSON.");
  }
}

export async function callAiProvider(
  env: AiProviderEnv,
  messages: ChatMessage[],
  options: { temperature: number; maxOutputTokens?: number; allowPaidFallback?: boolean },
): Promise<AiCallResult> {
  const maxOutputTokens = options.maxOutputTokens ?? 2048;
  const free = readProvider(env, "free");
  const paid = options.allowPaidFallback === false ? null : readProvider(env, "paid");
  if (free) {
    try {
      return {
        value: await invoke(free, messages, options.temperature, maxOutputTokens),
        provider: "free",
        model: free.model,
        estimatedMaxCostUsd: null,
      };
    } catch (error) {
      if (!paid || env.AI_PAID_FALLBACK_ENABLED !== "true") throw error;
      // Paid use is opt-in and blocked unless the configured worst-case request estimate fits the hard cap.
    }
  } else if (!paid || env.AI_PAID_FALLBACK_ENABLED !== "true" || options.allowPaidFallback === false) {
    throw new Error("No free AI provider is configured. Paid fallback is disabled; configure AI_FREE_API_URL, AI_FREE_API_KEY, and AI_FREE_MODEL. No paid provider was called.");
  }

  if (!paid || env.AI_PAID_FALLBACK_ENABLED !== "true" || options.allowPaidFallback === false) {
    throw new Error("Free AI provider unavailable and paid fallback is disabled. No paid provider was called.");
  }
  const estimatedMaxCostUsd = paidRequestCeiling(
    env,
    new TextEncoder().encode(JSON.stringify(messages)).length,
    maxOutputTokens,
  );
  return {
    value: await invoke(paid, messages, options.temperature, maxOutputTokens),
    provider: "paid",
    model: paid.model,
    estimatedMaxCostUsd,
  };
}

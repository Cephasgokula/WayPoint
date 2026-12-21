// Fixed origins prevent a configuration mistake from forwarding API keys to another service.
export function inference(complex = false) {
  const env = process.env;
  if (env.AGENT_MODE === "groq" && env.GROQ_API_KEY) return {
    provider: "groq" as const, key: env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1/chat/completions",
    model: complex ? env.GROQ_COMPLEX_MODEL || "openai/gpt-oss-120b" : env.GROQ_MODEL || "openai/gpt-oss-20b",
  };
  if (env.AGENT_MODE === "openai" && env.OPENAI_API_KEY) return {
    provider: "openai" as const, key: env.OPENAI_API_KEY, url: "https://api.openai.com/v1/chat/completions",
    model: env.OPENAI_MODEL || "gpt-4o-mini",
  };
}

export async function complete(config: NonNullable<ReturnType<typeof inference>>, signal: AbortSignal, body: object) {
  const response = await fetch(config.url, {
    method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.key },
    body: JSON.stringify({ model: config.model, store: config.provider === "openai" ? false : undefined, ...body }),
  });
  if (!response.ok) throw new Error("Inference unavailable");
  return response.json();
}

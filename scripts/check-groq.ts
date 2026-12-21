// Explicit live smoke test. Keep this separate from the offline regression suite.
import assert from "node:assert/strict";
import { classify, classifyOnline } from "../lib/routing";
import { inference } from "../lib/inference";

process.env.AGENT_MODE = "groq";
assert.ok(process.env.GROQ_API_KEY, "Set GROQ_API_KEY for this process");
const request = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const response = await request(url, options);
  const limit = (unit: string) => response.headers.get("x-ratelimit-limit-" + unit);
  console.log("HTTP", response.status, "request limit", limit("requests"), "token limit", limit("tokens"));
  return response;
};

async function check() {
  for (const message of ["Check booking BK1002.", "Check the flight and refund for BK1002."]) {
    const local = classify(message);
    const start = performance.now();
    const { issues, tokens } = await classifyOnline(message, [], local, new AbortController().signal);
    console.log(inference(local.length > 1)?.model, tokens.source, Math.round(performance.now() - start), "ms");
    if (tokens.source !== "groq" || local.some(v => !issues.some(i => i.intent === v.intent && i.id === v.id)))
      process.exitCode = 1;
  }
}

check();

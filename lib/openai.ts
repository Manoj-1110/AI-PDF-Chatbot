import OpenAI from "openai";

// This talks to Google's Gemini API, not OpenAI — Gemini exposes an
// OpenAI-compatible endpoint, so the `openai` SDK works unmodified against it.
// Swapped in because Gemini has a genuinely free tier; switch back to a plain
// `new OpenAI({ apiKey })` (no baseURL) to use real OpenAI instead.
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";

let client: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (client) return client;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY environment variable");
  }

  client = new OpenAI({ apiKey, baseURL: GEMINI_BASE_URL });
  return client;
}

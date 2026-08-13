export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const CHUNK_SIZE = 500;
export const CHUNK_OVERLAP = 50;

export const EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_BATCH_SIZE = 100;

// Must match the `vector(1536)` column in supabase/schema.sql. Gemini's
// embedding model defaults to 3072 dims and ignores the OpenAI-compat
// endpoint's `dimensions` param, so lib/embeddings.ts truncates to this
// length itself rather than requesting it from the API.
export const EMBEDDING_DIMENSIONS = 1536;

// "gemini-2.5-flash" returns 404 for newer API keys ("no longer available to
// new users") — using Google's stable alias instead so this doesn't rot again
// as they roll out new model versions.
export const CHAT_MODEL = "gemini-flash-latest";

// Chunks whose top-match cosine similarity falls below this score are treated as
// "the document doesn't cover this" — the graph routes to noContext instead of
// calling the LLM, rather than letting it guess from a weak match.
// Calibrated for gemini-embedding-001 (truncated to EMBEDDING_DIMENSIONS), not
// OpenAI's text-embedding-3-small — live-tested top-match similarity landed
// around 0.70 for a genuinely relevant question and 0.46 for an unrelated one,
// so 0.55 sits with margin in that gap. Revisit if real usage misfires.
export const SIMILARITY_THRESHOLD = 0.55;

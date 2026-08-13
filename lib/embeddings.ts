import { getOpenAIClient } from "@/lib/openai";
import { EMBEDDING_MODEL, EMBEDDING_DIMENSIONS } from "@/lib/constants";

// Gemini's embedding model returns 3072-dim vectors and ignores the
// OpenAI-compat endpoint's `dimensions` param. Truncating to the leading
// EMBEDDING_DIMENSIONS values and renormalizing to unit length is the
// documented way to shrink it losslessly enough for retrieval quality.
function truncateAndNormalize(vector: number[], dimensions: number): number[] {
  const truncated = vector.slice(0, dimensions);
  const norm = Math.sqrt(truncated.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? truncated : truncated.map((value) => value / norm);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const openai = getOpenAIClient();
  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: texts,
  });

  // Not indexing by item.index: Gemini's OpenAI-compat endpoint omits that
  // field for the first item in a batch (protobuf JSON drops fields equal to
  // their default value, and 0 is the default for an int), which silently
  // dropped chunk 0's embedding. Response order matches input order for both
  // OpenAI and Gemini, so trust array position instead.
  return response.data.map((item) =>
    truncateAndNormalize(item.embedding, EMBEDDING_DIMENSIONS)
  );
}

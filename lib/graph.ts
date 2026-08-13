import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { getSupabaseClient } from "@/lib/supabase";
import { getOpenAIClient } from "@/lib/openai";
import { embedTexts } from "@/lib/embeddings";
import { CHAT_MODEL, SIMILARITY_THRESHOLD } from "@/lib/constants";
import { RetrievedChunk } from "@/lib/types";

const ChatStateAnnotation = Annotation.Root({
  question: Annotation<string>,
  documentId: Annotation<string>,
  // Carries the question's embedding from embedQuestion to retrieve; not part
  // of the API response shape, just internal hand-off between graph nodes.
  questionEmbedding: Annotation<number[]>,
  chunks: Annotation<RetrievedChunk[]>,
  answer: Annotation<string>,
});

type ChatGraphState = typeof ChatStateAnnotation.State;

async function embedQuestion(
  state: ChatGraphState
): Promise<Partial<ChatGraphState>> {
  const [questionEmbedding] = await embedTexts([state.question]);
  return { questionEmbedding };
}

async function retrieve(
  state: ChatGraphState
): Promise<Partial<ChatGraphState>> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: state.questionEmbedding,
    match_document_id: state.documentId,
    match_count: 5,
  });

  if (error) {
    throw new Error(`Failed to retrieve chunks: ${error.message}`);
  }

  const chunks: RetrievedChunk[] = (data ?? []).map((row) => ({
    content: row.content,
    similarity: row.similarity,
  }));

  return { chunks };
}

function routeAfterRetrieve(state: ChatGraphState): "generate" | "noContext" {
  const topSimilarity = state.chunks[0]?.similarity ?? 0;
  return topSimilarity < SIMILARITY_THRESHOLD ? "noContext" : "generate";
}

async function generate(
  state: ChatGraphState
): Promise<Partial<ChatGraphState>> {
  const openai = getOpenAIClient();
  const context = state.chunks.map((chunk) => chunk.content).join("\n\n---\n\n");

  const completion = await openai.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      {
        role: "system",
        content:
          "Answer the question using ONLY the context below. " +
          "If the context does not contain the answer, say you don't know — do not use outside knowledge.\n\n" +
          `Context:\n${context}`,
      },
      { role: "user", content: state.question },
    ],
  });

  return { answer: completion.choices[0]?.message?.content ?? "" };
}

function noContext(): Partial<ChatGraphState> {
  return {
    answer: "This document doesn't appear to cover that question.",
  };
}

const graph = new StateGraph(ChatStateAnnotation)
  .addNode("embedQuestion", embedQuestion)
  .addNode("retrieve", retrieve)
  .addNode("generate", generate)
  .addNode("noContext", noContext)
  .addEdge(START, "embedQuestion")
  .addEdge("embedQuestion", "retrieve")
  .addConditionalEdges("retrieve", routeAfterRetrieve, {
    generate: "generate",
    noContext: "noContext",
  })
  .addEdge("generate", END)
  .addEdge("noContext", END);

export const chatGraph = graph.compile();

# AI PDF Chatbot — Build Spec

> **How to use:** save this file in an empty folder as `SPEC.md`, run `claude` in that folder,
> and send: *"Read SPEC.md. Build Phase 1 only, then stop and tell me how to verify it."*
> Work through the phases one at a time. Do not let it build everything in one shot.

---

## Goal

Build a web app where a user uploads a PDF, then asks questions about it in a chat
interface. Answers must come from retrieved passages of that specific PDF, not from the
model's general knowledge. If nothing relevant is found in the document, the app says so
rather than guessing.

## Stack — use exactly this

- **Next.js 15** (App Router) + **TypeScript** + **Tailwind CSS** — single app, no separate server
- **Next.js API routes** as the backend (these run on Node.js; do not create an Express server)
- **Supabase** Postgres with the **pgvector** extension as the vector store
- `@supabase/supabase-js` as the client, called only from API routes
- **LangChain JS** — for `RecursiveCharacterTextSplitter` only
- **LangGraph JS** (`@langchain/langgraph`) — for the question-answering flow
- **OpenAI API** — `text-embedding-3-small` (1536 dimensions) for embeddings, `gpt-4o-mini` for generation
- `pdf-parse` for PDF text extraction

## Hard constraints

- **One Next.js app in one repo.** No monorepo, no workspaces, no separate backend service.
- **No authentication.** Single-user local app. Do not add Supabase Auth, NextAuth, or login screens.
- **No streaming responses** in the initial build. Plain JSON responses. Streaming can come later.
- **No `any` types.** Define proper interfaces for state and API payloads.
- Keep secrets in `.env.local` and commit a `.env.example` with empty values.
- Do not invent extra features (no multi-file chat, no summarization tab, no dark mode toggle)
  unless I ask for them.

## Environment variables

```
OPENAI_API_KEY=
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

The service role key bypasses row-level security, so it must be used **only** inside API
routes. Never import the Supabase client into a client component, and never prefix that key
with `NEXT_PUBLIC_` — that would ship it to the browser.

---

## Database schema

Generate this as `supabase/schema.sql` for me to paste into the Supabase SQL Editor.

```sql
create extension if not exists vector;

create table documents (
  id         uuid primary key default gen_random_uuid(),
  filename   text not null,
  created_at timestamptz default now()
);

create table chunks (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid references documents(id) on delete cascade,
  chunk_index int not null,
  content     text not null,
  embedding   vector(1536)
);

create index on chunks using hnsw (embedding vector_cosine_ops);
```

And the similarity search function — retrieval must happen in Postgres, not in JavaScript:

```sql
create or replace function match_chunks (
  query_embedding vector(1536),
  match_document_id uuid,
  match_count int default 5
)
returns table (id uuid, content text, chunk_index int, similarity float)
language sql stable
as $$
  select
    chunks.id,
    chunks.content,
    chunks.chunk_index,
    1 - (chunks.embedding <=> query_embedding) as similarity
  from chunks
  where chunks.document_id = match_document_id
  order by chunks.embedding <=> query_embedding
  limit match_count;
$$;
```

Note: `<=>` is pgvector's cosine distance operator, so `1 - distance` gives cosine similarity.

**Why this has to be a SQL function.** Supabase's REST layer can't express
`ORDER BY embedding <=> $1` with a parameter vector, so vector search must live inside a
Postgres function and be called via `.rpc()`. This is not optional — do not attempt to fetch
all chunks and compute similarity in JavaScript, which defeats the index and doesn't scale.

The `supabase-js` client serializes number arrays into the `vector` type for you, so pass
embeddings as plain `number[]` — no manual string formatting or `::vector` casting needed.

---

## Ingestion pipeline — `POST /api/upload`

1. Accept a PDF via `multipart/form-data`, read it into a Buffer.
2. Extract text with `pdf-parse`. **Gotcha:** import it as
   `import pdfParse from "pdf-parse/lib/pdf-parse.js"` — the package's index file runs
   debug code that looks for a local test PDF and crashes.
3. Insert a row into `documents`, keep the returned `id`.
4. Split the text using LangChain:
   ```ts
   new RecursiveCharacterTextSplitter({ chunkSize: 500, chunkOverlap: 50 })
   ```
   The overlap exists so a sentence spanning a chunk boundary isn't cut in half.
5. Embed all chunks by passing the **array** of chunk texts to OpenAI's embeddings endpoint
   in one call per batch (batch size 100), not one HTTP request per chunk.
6. Batch-insert chunks with their `document_id`, `chunk_index`, `content`, and `embedding` in
   a single `.insert()` call per batch — pass an array of row objects, not one insert per chunk.
7. Return `{ documentId, filename, chunkCount }`.

Reject non-PDF mimetypes and files over 10 MB with a clear 400 error.

---

## Retrieval flow — LangGraph

Build this in `lib/graph.ts` as a `StateGraph`. State shape:

```ts
type ChatState = {
  question: string;
  documentId: string;
  chunks: { content: string; similarity: number }[];
  answer: string;
};
```

**Nodes:**

- `embedQuestion` — embed the user's question with the same `text-embedding-3-small` model.
- `retrieve` — call `supabase.rpc("match_chunks", { query_embedding, match_document_id, match_count: 5 })`
  and store the returned rows in state. Similarity math stays in the SQL function.
- `generate` — build a system prompt containing only the retrieved chunk text, instructing
  the model to answer strictly from that context. Call `gpt-4o-mini`.
- `noContext` — set `answer` to a message saying the document doesn't appear to cover that
  question. Does not call the LLM.

**Edges:**

```
START → embedQuestion → retrieve → [conditional] → generate → END
                                                 → noContext → END
```

The conditional edge after `retrieve` routes to `noContext` when the top chunk's similarity
is below `0.3`, otherwise to `generate`. Put that threshold in a named constant with a
comment, not inline.

This branch is the reason the flow is a graph rather than a linear chain — keep it explicit
and readable.

---

## Chat endpoint — `POST /api/chat`

Body: `{ documentId: string, question: string }`.
Invoke the graph, return `{ answer, sources: chunks }`.
Handle errors with real status codes and messages; no silent failures.

---

## Frontend

Single page, `app/page.tsx`:

- Upload area (drag-drop or file picker) with a visible loading state during ingestion —
  embedding a long PDF takes several seconds, so the user needs feedback.
- Once uploaded, show the filename and chunk count, and reveal the chat panel.
- Chat: message list (user right, assistant left), text input, send button, Enter to submit.
- Under each assistant message, a collapsible "Sources" section showing the retrieved chunks
  with their similarity scores. This makes the retrieval visible and is worth demoing.
- Keep conversation history in React state. Clean, plain Tailwind. No component library.

---

## Build phases — stop after each one

**Phase 1** — Scaffold the Next.js app, install dependencies, create `.env.example`,
write `supabase/schema.sql`. Then stop and tell me how to verify.

**Phase 2** — Ingestion: `/api/upload` end to end. Then stop and give me a `curl` command
plus the SQL query to confirm chunks and embeddings landed in the database.

**Phase 3** — Retrieval: the LangGraph flow and `/api/chat`. Then stop and give me a `curl`
command that asks a question and returns an answer. Also give me a question that should
trigger the `noContext` branch so I can confirm the guardrail fires.

**Phase 4** — Frontend UI wired to both endpoints.

**Phase 5** — Polish: error states, empty states, README with setup steps.

At the end of each phase: list the files you created or changed, and tell me exactly what to
run to verify it works. Do not start the next phase until I say so.

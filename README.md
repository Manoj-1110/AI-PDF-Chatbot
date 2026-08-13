# AI PDF Chatbot

Upload a PDF, then ask questions about it. Answers are generated strictly from
retrieved passages of that document — if nothing relevant is found, the app
says so instead of guessing from general knowledge.

## Stack

- **Next.js 15** (App Router) + TypeScript + Tailwind CSS — one app, API routes as the backend
- **Supabase** Postgres with **pgvector** as the vector store
- **LangGraph JS** (`@langchain/langgraph`) for the question-answering flow — a
  four-node state graph (`embedQuestion` → `retrieve` → conditional → `generate`/`noContext`)
- **LangChain JS** (`@langchain/textsplitters`) for chunking (`RecursiveCharacterTextSplitter`)
- **Google Gemini** for embeddings and generation, via its OpenAI-compatible endpoint
  (see [Why Gemini, not OpenAI](#why-gemini-not-openai) below)
- `pdf-parse` for PDF text extraction

## Prerequisites

- Node.js 18.18+ (developed against Node 26)
- A [Supabase](https://supabase.com) account (free tier is enough)
- A [Google AI Studio](https://aistudio.google.com) account for a Gemini API key (free tier is enough)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create a Supabase project and apply the schema

1. Create a project at [supabase.com](https://supabase.com).
2. Open the SQL Editor and run the entire contents of [`supabase/schema.sql`](supabase/schema.sql).
   This creates the `documents` and `chunks` tables, enables the `vector` extension,
   adds an HNSW index, and defines the `match_chunks` similarity-search function.
3. From Project Settings → API, copy the **Project URL** and the **service_role**
   (or, on newer projects, the `sb_secret_...` **secret key** — Supabase has been
   migrating away from JWT-style keys; use whichever one is labeled as the
   server-side/secret key, never the `anon`/publishable one).

### 3. Get a Gemini API key

1. Go to [aistudio.google.com](https://aistudio.google.com), sign in, and create an API key.
2. No payment method is required for the free tier used here.

### 4. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```
GEMINI_API_KEY=...
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
```

`NEXT_PUBLIC_SUPABASE_URL` should be the bare project URL — no trailing slash,
no `/rest/v1` path appended. `SUPABASE_SERVICE_ROLE_KEY` is used server-side
only (in API routes); it's never imported into client components and never
prefixed with `NEXT_PUBLIC_`.

### 5. Run it

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), upload a PDF, and ask it questions.

## How it works

1. **Upload** (`/api/upload`): extracts text with `pdf-parse`, splits it into
   500-character chunks with 50-character overlap, embeds the chunks in
   batches, and stores them in Supabase alongside their vectors.
2. **Chat** (`/api/chat`): runs the LangGraph flow in [`lib/graph.ts`](lib/graph.ts) —
   embeds the question, retrieves the 5 most similar chunks via the
   `match_chunks` Postgres function (so the similarity search runs inside the
   database, not in application code), then either generates an answer
   grounded in those chunks or, if the best match is too weak, returns a
   fixed "this document doesn't cover that" response without calling the LLM.
3. The threshold for that guardrail lives in `SIMILARITY_THRESHOLD` in
   [`lib/constants.ts`](lib/constants.ts).

## Why Gemini, not OpenAI

This project was originally specced against OpenAI (`text-embedding-3-small`
and `gpt-4o-mini`). It was switched to Google Gemini so it can be run and
tested without a paid API key — Gemini's free tier covers both chat and
embeddings with no credit card required. Gemini exposes an OpenAI-compatible
endpoint, so the code still uses the `openai` npm package unmodified — only
the base URL, API key, and model names differ (see [`lib/openai.ts`](lib/openai.ts)
and [`lib/constants.ts`](lib/constants.ts)).

Two Gemini-specific quirks worth knowing if you touch this code:

- Gemini's embedding model returns 3072-dimensional vectors by default and its
  OpenAI-compat endpoint ignores the standard `dimensions` parameter, so
  [`lib/embeddings.ts`](lib/embeddings.ts) truncates to 1536 dimensions (to
  match `vector(1536)` in the schema) and renormalizes to unit length.
- That same endpoint omits the `index` field on the first item of a batch
  response (a protobuf-JSON quirk where `0` is dropped as a default value).
  `lib/embeddings.ts` relies on response array order instead of `item.index`
  to avoid silently losing the first chunk's embedding.

Switching back to real OpenAI just means removing the `baseURL` in
`lib/openai.ts`, restoring the `text-embedding-3-small`/`gpt-4o-mini` model
names in `lib/constants.ts`, dropping the truncation step, and re-checking the
`SIMILARITY_THRESHOLD` calibration (it was retuned to 0.55 empirically for
Gemini's embeddings — OpenAI's embeddings will have a different score
distribution).

## Limits

- PDF uploads are capped at 10 MB (`MAX_UPLOAD_SIZE_BYTES` in `lib/constants.ts`).
- No auth — this is a single-user local app.
- No streaming — responses are plain JSON.
- Gemini's free tier is rate-limited; heavy or concurrent usage may hit those limits.

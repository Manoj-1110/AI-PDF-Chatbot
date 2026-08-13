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

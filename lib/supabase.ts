import { createClient, SupabaseClient } from "@supabase/supabase-js";

// These must be `type` aliases, not `interface` declarations: this version of
// postgrest-js infers Row/Insert/Update through nested conditional types, and
// `interface`-typed leaves collapse that inference to `never`.
export type DocumentRow = {
  id: string;
  filename: string;
  created_at: string;
};

export type ChunkRow = {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  embedding: number[];
};

export type ChunkInsert = {
  document_id: string;
  chunk_index: number;
  content: string;
  embedding: number[];
};

export type MatchChunksRow = {
  id: string;
  content: string;
  chunk_index: number;
  similarity: number;
};

export type Database = {
  public: {
    Tables: {
      documents: {
        Row: DocumentRow;
        Insert: { filename: string };
        Update: Partial<{ filename: string }>;
        Relationships: [];
      };
      chunks: {
        Row: ChunkRow;
        Insert: ChunkInsert;
        Update: Partial<ChunkInsert>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      match_chunks: {
        Args: {
          query_embedding: number[];
          match_document_id: string;
          match_count?: number;
        };
        Returns: MatchChunksRow[];
      };
    };
  };
};

let client: SupabaseClient<Database> | null = null;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (client) return client;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable"
    );
  }

  client = createClient<Database>(supabaseUrl, supabaseServiceRoleKey);
  return client;
}

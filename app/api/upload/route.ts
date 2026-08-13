import { NextRequest, NextResponse } from "next/server";
import { PDFParse } from "pdf-parse";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { getSupabaseClient } from "@/lib/supabase";
import { embedTexts } from "@/lib/embeddings";
import {
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  EMBEDDING_BATCH_SIZE,
  MAX_UPLOAD_SIZE_BYTES,
} from "@/lib/constants";
import { UploadResponse, ApiErrorResponse } from "@/lib/types";

export async function POST(
  request: NextRequest
): Promise<NextResponse<UploadResponse | ApiErrorResponse>> {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'Missing "file" field in form data' },
      { status: 400 }
    );
  }

  if (file.type !== "application/pdf") {
    return NextResponse.json(
      { error: "Only application/pdf files are supported" },
      { status: 400 }
    );
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File exceeds the 10 MB limit" },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  const parser = new PDFParse({ data: buffer });
  let text: string;
  try {
    const parsed = await parser.getText();
    text = parsed.text.trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to parse PDF";
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    await parser.destroy();
  }

  if (!text) {
    return NextResponse.json(
      { error: "No extractable text found in PDF" },
      { status: 400 }
    );
  }

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: CHUNK_SIZE,
    chunkOverlap: CHUNK_OVERLAP,
  });
  const chunks = await splitter.splitText(text);

  if (chunks.length === 0) {
    return NextResponse.json(
      { error: "No extractable text found in PDF" },
      { status: 400 }
    );
  }

  let supabase: ReturnType<typeof getSupabaseClient>;
  try {
    supabase = getSupabaseClient();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to reach the database";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const { data: document, error: documentError } = await supabase
    .from("documents")
    .insert({ filename: file.name })
    .select()
    .single();

  if (documentError || !document) {
    return NextResponse.json(
      {
        error: `Failed to create document record: ${
          documentError?.message ?? "unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  try {
    for (let start = 0; start < chunks.length; start += EMBEDDING_BATCH_SIZE) {
      const batch = chunks.slice(start, start + EMBEDDING_BATCH_SIZE);
      const batchEmbeddings = await embedTexts(batch);

      const rows = batch.map((content, i) => ({
        document_id: document.id,
        chunk_index: start + i,
        content,
        embedding: batchEmbeddings[i],
      }));

      const { error: chunksError } = await supabase.from("chunks").insert(rows);
      if (chunksError) {
        throw new Error(chunksError.message);
      }
    }
  } catch (error) {
    await supabase.from("documents").delete().eq("id", document.id);
    const message =
      error instanceof Error ? error.message : "Failed to embed and store chunks";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({
    documentId: document.id,
    filename: document.filename,
    chunkCount: chunks.length,
  });
}

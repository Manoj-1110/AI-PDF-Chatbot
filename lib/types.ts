export type UploadResponse = {
  documentId: string;
  filename: string;
  chunkCount: number;
};

export type ChatRequestBody = {
  documentId: string;
  question: string;
};

export type RetrievedChunk = {
  content: string;
  similarity: number;
};

export type ChatResponse = {
  answer: string;
  sources: RetrievedChunk[];
};

export type ApiErrorResponse = {
  error: string;
};

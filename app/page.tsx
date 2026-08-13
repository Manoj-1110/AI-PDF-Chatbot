"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import type {
  ApiErrorResponse,
  ChatResponse,
  RetrievedChunk,
  UploadResponse,
} from "@/lib/types";
import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/constants";

function validateFile(file: File): string | null {
  if (file.type !== "application/pdf") {
    return "Only PDF files are supported.";
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return "File exceeds the 10 MB limit.";
  }
  return null;
}

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: RetrievedChunk[];
};

function isApiErrorResponse(body: unknown): body is ApiErrorResponse {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).error === "string"
  );
}

export default function Home() {
  const [documentInfo, setDocumentInfo] = useState<UploadResponse | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  async function handleFile(file: File) {
    if (uploading) return;

    const validationError = validateFile(file);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setUploadError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isApiErrorResponse(body) ? body.error : "Upload failed");
      }
      setDocumentInfo(body as UploadResponse);
      setMessages([]);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function onFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void handleFile(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  async function handleAsk(event: FormEvent) {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!documentInfo || !trimmedQuestion || asking) return;

    setQuestion("");
    setChatError(null);
    setMessages((prev) => [...prev, { role: "user", content: trimmedQuestion }]);
    setAsking(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: documentInfo.documentId,
          question: trimmedQuestion,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isApiErrorResponse(body) ? body.error : "Failed to get an answer");
      }
      const chatResponse = body as ChatResponse;
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: chatResponse.answer, sources: chatResponse.sources },
      ]);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Failed to get an answer");
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center bg-zinc-50 px-4 py-10 dark:bg-zinc-950">
      <div className="flex w-full max-w-2xl flex-col gap-6">
        <header>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
            AI PDF Chatbot
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Upload a PDF, then ask questions about it. Answers come only from the document.
          </p>
        </header>

        {!documentInfo ? (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
              isDragging
                ? "border-zinc-900 bg-zinc-100 dark:border-zinc-50 dark:bg-zinc-900"
                : "border-zinc-300 dark:border-zinc-700"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={onFileInputChange}
            />
            {uploading ? (
              <>
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-50" />
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Uploading and processing PDF…
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Drop a PDF here, or click to choose a file
                </p>
                <p className="text-xs text-zinc-400">PDF only, up to 10&nbsp;MB</p>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <p className="font-medium text-zinc-900 dark:text-zinc-50">
                {documentInfo.filename}
              </p>
              <p className="text-zinc-500 dark:text-zinc-400">
                {documentInfo.chunkCount} chunks indexed
              </p>
            </div>
            <button
              onClick={() => {
                setDocumentInfo(null);
                setMessages([]);
                setChatError(null);
              }}
              className="text-xs font-medium text-zinc-500 underline hover:text-zinc-900 dark:hover:text-zinc-50"
            >
              Upload a different PDF
            </button>
          </div>
        )}

        {uploadError && <p className="text-sm text-red-600 dark:text-red-400">{uploadError}</p>}

        {documentInfo && (
          <div className="flex flex-col gap-4">
            <div className="flex min-h-96 flex-col gap-4 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              {messages.length === 0 ? (
                <p className="m-auto text-sm text-zinc-400">
                  Ask a question about the document to get started.
                </p>
              ) : (
                messages.map((message, index) => <ChatBubble key={index} message={message} />)
              )}
              {asking && (
                <div className="mr-auto max-w-[85%] rounded-2xl rounded-bl-sm bg-zinc-100 px-4 py-2 text-sm text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                  Thinking…
                </div>
              )}
            </div>

            {chatError && <p className="text-sm text-red-600 dark:text-red-400">{chatError}</p>}

            <form onSubmit={handleAsk} className="flex gap-2">
              <input
                type="text"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask a question about this document…"
                className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
              />
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-50 dark:text-zinc-900"
              >
                Send
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex flex-col gap-1 ${isUser ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm ${
          isUser
            ? "rounded-br-sm bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
            : "rounded-bl-sm bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50"
        }`}
      >
        {message.content}
      </div>
      {!isUser && message.sources && message.sources.length > 0 && (
        <Sources sources={message.sources} />
      )}
    </div>
  );
}

function Sources({ sources }: { sources: RetrievedChunk[] }) {
  return (
    <details className="max-w-[85%] rounded-lg border border-zinc-200 bg-white text-xs dark:border-zinc-800 dark:bg-zinc-900">
      <summary className="cursor-pointer select-none px-3 py-1.5 font-medium text-zinc-500 dark:text-zinc-400">
        Sources ({sources.length})
      </summary>
      <ul className="flex flex-col gap-2 border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
        {sources.map((source, index) => (
          <li key={index} className="text-zinc-600 dark:text-zinc-400">
            <span className="font-mono text-zinc-400 dark:text-zinc-500">
              {(source.similarity * 100).toFixed(1)}%
            </span>{" "}
            {source.content}
          </li>
        ))}
      </ul>
    </details>
  );
}

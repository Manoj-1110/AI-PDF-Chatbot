import { NextRequest, NextResponse } from "next/server";
import { chatGraph } from "@/lib/graph";
import { ChatRequestBody, ChatResponse, ApiErrorResponse } from "@/lib/types";

function isChatRequestBody(body: unknown): body is ChatRequestBody {
  if (typeof body !== "object" || body === null) return false;
  const candidate = body as Record<string, unknown>;
  return (
    typeof candidate.documentId === "string" &&
    candidate.documentId.length > 0 &&
    typeof candidate.question === "string" &&
    candidate.question.length > 0
  );
}

export async function POST(
  request: NextRequest
): Promise<NextResponse<ChatResponse | ApiErrorResponse>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON" },
      { status: 400 }
    );
  }

  if (!isChatRequestBody(body)) {
    return NextResponse.json(
      { error: '"documentId" and "question" are required string fields' },
      { status: 400 }
    );
  }

  try {
    const result = await chatGraph.invoke({
      question: body.question,
      documentId: body.documentId,
      chunks: [],
      answer: "",
    });

    return NextResponse.json({
      answer: result.answer,
      sources: result.chunks,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to answer question";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

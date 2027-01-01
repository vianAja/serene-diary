import { NextResponse } from "next/server";
import {
  getPublicNoteByShareToken,
  isValidPublicShareToken,
  NoteStorageError,
} from "@/lib/notes";

export const dynamic = "force-dynamic";

const PUBLIC_READONLY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  _request: Request,
  props: { params: Promise<{ token: string }> },
) {
  const { token } = await props.params;
  if (!isValidPublicShareToken(token)) {
    return NextResponse.json(
      { error: "Shared note not found." },
      { status: 404, headers: PUBLIC_READONLY_HEADERS },
    );
  }

  try {
    const note = await getPublicNoteByShareToken(token);
    if (!note) {
      return NextResponse.json(
        { error: "Shared note not found." },
        { status: 404, headers: PUBLIC_READONLY_HEADERS },
      );
    }

    return NextResponse.json({ note }, { headers: PUBLIC_READONLY_HEADERS });
  } catch (error) {
    console.error("GET /api/share/[token] error:", error);
    if (error instanceof NoteStorageError) {
      return NextResponse.json(
        { error: "Shared note temporarily unavailable." },
        { status: 503, headers: PUBLIC_READONLY_HEADERS },
      );
    }
    return NextResponse.json(
      { error: "Failed to load shared note." },
      { status: 500, headers: PUBLIC_READONLY_HEADERS },
    );
  }
}

function methodNotAllowed() {
  return NextResponse.json(
    { error: "Method Not Allowed. Public shared notes are strictly read-only." },
    { status: 405, headers: { ...PUBLIC_READONLY_HEADERS, Allow: "GET" } },
  );
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

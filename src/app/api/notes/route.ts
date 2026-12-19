import { NextResponse } from "next/server";
import { getSignedInUserEmail } from "@/lib/authorized-user";
import {
  createNote,
  getNotesForUser,
  isNoteVisibility,
  NoteStorageError,
  type NoteVisibility,
} from "@/lib/notes";

export const dynamic = "force-dynamic";

const MAX_TITLE_LEN = 300;
const MAX_CONTENT_LEN = 200_000;
const MAX_CATEGORY_LEN = 100;

export async function GET() {
  const userId = await getSignedInUserEmail();
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in to view notes." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const notes = await getNotesForUser(userId);
    return NextResponse.json(
      { notes },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/notes error:", error);
    if (error instanceof NoteStorageError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: "Failed to load notes." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: Request) {
  const userId = await getSignedInUserEmail();

  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in to create notes." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: {
    title?: unknown;
    content?: unknown;
    category?: unknown;
    visibility?: unknown;
    isPinned?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (typeof body.title !== "string" || !body.title.trim()) {
    return NextResponse.json(
      { error: "Title is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (body.title.trim().length > MAX_TITLE_LEN) {
    return NextResponse.json(
      { error: `Title must be ${MAX_TITLE_LEN} characters or fewer.` },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.content !== undefined && typeof body.content !== "string") {
    return NextResponse.json(
      { error: "Invalid note content." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (typeof body.content === "string" && body.content.length > MAX_CONTENT_LEN) {
    return NextResponse.json(
      { error: "Note content is too large." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.category !== undefined && typeof body.category !== "string") {
    return NextResponse.json(
      { error: "Invalid category." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (typeof body.category === "string" && body.category.trim().length > MAX_CATEGORY_LEN) {
    return NextResponse.json(
      { error: `Category must be ${MAX_CATEGORY_LEN} characters or fewer.` },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.visibility !== undefined && !isNoteVisibility(body.visibility)) {
    return NextResponse.json(
      { error: "Invalid note visibility." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.isPinned !== undefined && typeof body.isPinned !== "boolean") {
    return NextResponse.json(
      { error: "Invalid isPinned value." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const newNote = await createNote({
      userId,
      authorEmail: userId,
      title: body.title,
      content: typeof body.content === "string" ? body.content : "",
      category: typeof body.category === "string" && body.category.trim() ? body.category : "General",
      visibility: (body.visibility as NoteVisibility | undefined) || "private",
      isPinned: typeof body.isPinned === "boolean" ? body.isPinned : false,
    });

    return NextResponse.json(
      { note: newNote },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("POST /api/notes error:", error);
    const status = error instanceof NoteStorageError ? 503 : 500;
    const message =
      error instanceof NoteStorageError
        ? error.message
        : "Failed to create note. Please try again.";
    return NextResponse.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}

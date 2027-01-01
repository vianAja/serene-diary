import { NextResponse } from "next/server";
import { getSignedInUserEmail } from "@/lib/authorized-user";
import {
  deleteNote,
  getNoteById,
  isNoteVisibility,
  NoteForbiddenError,
  NoteNotFoundError,
  NoteStorageError,
  updateNote,
  type NoteAccessResult,
  type NoteVisibility,
} from "@/lib/notes";

export const dynamic = "force-dynamic";

const MAX_TITLE_LEN = 300;
const MAX_CONTENT_LEN = 200_000;
const MAX_CATEGORY_LEN = 100;

export async function GET(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const userId = await getSignedInUserEmail();
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized. Use /api/share/[token] for publicly shared notes." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  let result: NoteAccessResult;
  try {
    result = await getNoteById(id, userId);
  } catch (error) {
    console.error("GET /api/notes/[id] error:", error);
    if (error instanceof NoteStorageError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: "Failed to load note." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!result.canView || !result.note) {
    return NextResponse.json(
      { error: "Note not found or access denied." },
      {
        status: result.role === "unauthorized" ? (userId ? 403 : 401) : 404,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  return NextResponse.json(
    {
      note: result.note,
      canEdit: result.canEdit,
      role: result.role,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const userId = await getSignedInUserEmail();

  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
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

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Title must be a non-empty string." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (body.title.trim().length > MAX_TITLE_LEN) {
      return NextResponse.json(
        { error: `Title must be ${MAX_TITLE_LEN} characters or fewer.` },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  if (body.content !== undefined) {
    if (typeof body.content !== "string") {
      return NextResponse.json(
        { error: "Invalid note content." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (body.content.length > MAX_CONTENT_LEN) {
      return NextResponse.json(
        { error: "Note content is too large." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  if (body.category !== undefined) {
    if (typeof body.category !== "string" || body.category.trim().length > MAX_CATEGORY_LEN) {
      return NextResponse.json(
        { error: "Invalid category." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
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
    const updated = await updateNote(
      id,
      {
        title: typeof body.title === "string" ? body.title : undefined,
        content: typeof body.content === "string" ? body.content : undefined,
        category: typeof body.category === "string" ? body.category : undefined,
        visibility: body.visibility as NoteVisibility | undefined,
        isPinned: typeof body.isPinned === "boolean" ? body.isPinned : undefined,
      },
      userId,
    );
    return NextResponse.json(
      { note: updated },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    if (error instanceof NoteStorageError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof NoteForbiddenError) {
      return NextResponse.json(
        { error: error.message },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof NoteNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("PUT /api/notes/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update note." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function DELETE(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const userId = await getSignedInUserEmail();

  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    await deleteNote(id, userId);
    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    if (error instanceof NoteStorageError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof NoteForbiddenError) {
      return NextResponse.json(
        { error: error.message },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof NoteNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("DELETE /api/notes/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete note." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

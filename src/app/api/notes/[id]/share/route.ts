import { NextResponse } from "next/server";
import { getSignedInUserEmail } from "@/lib/authorized-user";
import {
  NoteForbiddenError,
  NoteNotFoundError,
  NoteStorageError,
  setNotePublicShare,
} from "@/lib/notes";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const userId = await getSignedInUserEmail();
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { enabled?: unknown; rotate?: unknown };
  try {
    body = (await request.json()) as { enabled?: unknown; rotate?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (typeof body.enabled !== "boolean") {
    return NextResponse.json(
      { error: "enabled (boolean) is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.rotate !== undefined && typeof body.rotate !== "boolean") {
    return NextResponse.json(
      { error: "rotate must be a boolean." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await props.params;

  try {
    const updated = await setNotePublicShare(
      id,
      {
        enabled: body.enabled,
        rotate: body.rotate === true,
      },
      userId,
    );

    return NextResponse.json(
      {
        note: updated,
        sharePath:
          updated.shareEnabled && updated.shareToken
            ? `/share/${updated.shareToken}`
            : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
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
    if (error instanceof NoteStorageError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("POST /api/notes/[id]/share error:", error);
    return NextResponse.json(
      { error: "Failed to update public share setting." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

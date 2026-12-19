import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import { loadDailyEntries, upsertChecklistEntry } from "@/lib/daily-checklist";

export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/checklist/[date] — returns map of { [entryId]: completed }
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ date: string }> },
) {
  try {
    const userId = await getAuthorizedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { date } = await params;
    if (!date || !ISO_DATE_RE.test(date)) {
      return NextResponse.json({ error: "Invalid date format" }, { status: 400 });
    }

    const entries = await loadDailyEntries(userId, date);
    return NextResponse.json(
      { entries },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/checklist/[date] error:", error);
    return NextResponse.json(
      { error: "Failed to load checklist entries" },
      { status: 500 },
    );
  }
}

// PATCH /api/checklist/[date] — toggle a single checklist entry
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ date: string }> },
) {
  try {
    const userId = await getAuthorizedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { date } = await params;
    if (!date || !ISO_DATE_RE.test(date)) {
      return NextResponse.json({ error: "Invalid date format" }, { status: 400 });
    }

    let body: {
      id?: unknown;
      label?: unknown;
      category?: unknown;
      description?: unknown;
      window?: unknown;
      position?: unknown;
      completed?: unknown;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id || id.length > 256 || typeof body.completed !== "boolean") {
      return NextResponse.json(
        { error: "id and completed (boolean) are required" },
        { status: 400 },
      );
    }

    await upsertChecklistEntry(
      userId,
      date,
      id,
      typeof body.label === "string" ? body.label.slice(0, 300) : "",
      typeof body.category === "string" ? body.category.slice(0, 100) : "",
      typeof body.description === "string" ? body.description.slice(0, 1000) : "",
      typeof body.window === "string" ? body.window.slice(0, 100) : "",
      typeof body.position === "number" && Number.isFinite(body.position)
        ? Math.trunc(body.position)
        : 0,
      body.completed,
    );

    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("PATCH /api/checklist/[date] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

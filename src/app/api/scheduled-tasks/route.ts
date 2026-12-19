import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  createScheduledTask,
  deleteScheduledTask,
  getScheduledTasksByDate,
  getScheduledTasksForRange,
} from "@/lib/scheduled-tasks";

export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const taskDate = searchParams.get("date");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    if (startDate && endDate) {
      if (!ISO_DATE_RE.test(startDate) || !ISO_DATE_RE.test(endDate)) {
        return NextResponse.json({ error: "Invalid date range format." }, { status: 400 });
      }
      const tasks = await getScheduledTasksForRange(startDate, endDate, userId);
      return NextResponse.json({ tasks }, { headers: { "Cache-Control": "no-store" } });
    }

    if (!taskDate) {
      return NextResponse.json({ tasks: [] }, { headers: { "Cache-Control": "no-store" } });
    }

    if (!ISO_DATE_RE.test(taskDate)) {
      return NextResponse.json({ error: "Invalid date format." }, { status: 400 });
    }

    const tasks = await getScheduledTasksByDate(taskDate, userId);
    return NextResponse.json({ tasks }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET /api/scheduled-tasks error:", error);
    return NextResponse.json({ error: "Failed to load scheduled tasks." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    title?: unknown;
    description?: unknown;
    category?: unknown;
    taskDate?: unknown;
    window?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const taskDate = typeof body.taskDate === "string" ? body.taskDate.trim().slice(0, 10) : "";

  if (!title || title.length > 300 || !ISO_DATE_RE.test(taskDate)) {
    return NextResponse.json(
      { error: "Title and valid YYYY-MM-DD date are required." },
      { status: 400 },
    );
  }

  try {
    const tasks = await createScheduledTask(
      {
        title,
        description: typeof body.description === "string" ? body.description.slice(0, 1000) : "",
        category: typeof body.category === "string" ? body.category.slice(0, 100) : undefined,
        taskDate,
        window: typeof body.window === "string" ? body.window.slice(0, 100) : undefined,
      },
      userId,
    );

    return NextResponse.json(
      { tasks },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("POST /api/scheduled-tasks error:", error);
    return NextResponse.json({ error: "Failed to create scheduled task." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim();

  if (!id || id.length > 256) {
    return NextResponse.json({ error: "Task id is required." }, { status: 400 });
  }

  try {
    await deleteScheduledTask(id, userId);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("DELETE /api/scheduled-tasks error:", error);
    return NextResponse.json({ error: "Failed to delete scheduled task." }, { status: 500 });
  }
}

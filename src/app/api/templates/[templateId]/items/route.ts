import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import { createTemplateItem, deleteTemplateItem } from "@/lib/template-library";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    templateId: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { label?: unknown; description?: unknown };
  try {
    body = (await request.json()) as { label?: unknown; description?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const label = typeof body.label === "string" ? body.label.trim() : "";
  if (!label || label.length > 300) {
    return NextResponse.json(
      { error: "Task title is required." },
      { status: 400 },
    );
  }

  const { templateId } = await context.params;
  const templates = await createTemplateItem(
    templateId,
    {
      label,
      description: typeof body.description === "string" ? body.description.slice(0, 1000) : "",
    },
    userId,
  );

  return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: Request, context: RouteContext) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { templateId } = await context.params;
  const { searchParams } = new URL(request.url);
  const itemId = searchParams.get("itemId")?.trim();

  if (!itemId || itemId.length > 256) {
    return NextResponse.json(
      { error: "Item id is required." },
      { status: 400 },
    );
  }

  const templates = await deleteTemplateItem(templateId, itemId, userId);
  return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
}

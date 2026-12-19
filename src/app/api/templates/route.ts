import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  createTemplate,
  getTemplateLibrary,
} from "@/lib/template-library";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const templates = await getTemplateLibrary(userId);
  return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: unknown; description?: unknown };
  try {
    body = (await request.json()) as { name?: unknown; description?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 200) {
    return NextResponse.json(
      { error: "Template name is required." },
      { status: 400 },
    );
  }

  const templates = await createTemplate(
    {
      name,
      description: typeof body.description === "string" ? body.description.slice(0, 1000) : "",
    },
    userId,
  );

  return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
}

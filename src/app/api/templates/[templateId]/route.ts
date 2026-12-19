import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  deleteTemplate,
  toggleTemplateActive,
  updateTemplate,
} from "@/lib/template-library";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    templateId: string;
  }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: unknown; description?: unknown; active?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    const { templateId } = await context.params;
    let templates;

    if (typeof body.active === "boolean") {
      templates = await toggleTemplateActive(templateId, body.active, userId);
    } else if (typeof body.name === "string" && body.name.trim()) {
      templates = await updateTemplate(
        templateId,
        {
          name: body.name.trim().slice(0, 200),
          description:
            typeof body.description === "string" ? body.description.slice(0, 1000) : "",
        },
        userId,
      );
    } else {
      return NextResponse.json(
        { error: "No supported update payload was provided." },
        { status: 400 },
      );
    }

    return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("PATCH /api/templates/[templateId] error:", error);
    return NextResponse.json(
      { error: "Failed to update template." },
      { status: 500 },
    );
  }
}

export async function DELETE(_: Request, context: RouteContext) {
  const userId = await getAuthorizedUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { templateId } = await context.params;
    const templates = await deleteTemplate(templateId, userId);

    return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("DELETE /api/templates/[templateId] error:", error);
    return NextResponse.json(
      { error: "Failed to delete template." },
      { status: 500 },
    );
  }
}

import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  KuliahItemNotFoundError,
  toggleKuliahItemManualDone,
} from "@/lib/kuliah-storage";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const userId = await getAuthorizedUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { itemId?: unknown; manualDone?: unknown };
  try {
    body = (await request.json()) as { itemId?: unknown; manualDone?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";
  if (!itemId || itemId.length > 256 || typeof body.manualDone !== "boolean") {
    return NextResponse.json(
      { error: "itemId dan manualDone (boolean) wajib diisi." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const updated = await toggleKuliahItemManualDone(
      itemId,
      body.manualDone,
      userId,
    );

    return NextResponse.json(
      { ok: true, item: updated },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof KuliahItemNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("PATCH /api/kuliah/items error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui status item kuliah." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import { toggleKuliahItemManualDone } from "@/lib/kuliah-storage";

export async function PATCH(request: Request) {
  const userId = await getAuthorizedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      itemId?: string;
      manualDone?: boolean;
    };

    if (!body.itemId || typeof body.manualDone !== "boolean") {
      return NextResponse.json(
        { error: "itemId dan manualDone (boolean) wajib diisi." },
        { status: 400 },
      );
    }

    const updated = await toggleKuliahItemManualDone(
      body.itemId,
      body.manualDone,
      userId,
    );

    return NextResponse.json({ ok: true, item: updated });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memperbarui status item kuliah.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

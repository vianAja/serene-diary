import { NextResponse } from "next/server";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import { loadKuliahSnapshotFromSupabase } from "@/lib/kuliah-storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await getAuthorizedUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const snapshot = await loadKuliahSnapshotFromSupabase(userId);
    return NextResponse.json(
      { snapshot },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/kuliah error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data kuliah dari Supabase." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

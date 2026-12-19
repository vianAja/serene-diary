import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getDefaultOwnerEmail } from "@/lib/app-env";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  loadKuliahSnapshotFromSupabase,
  syncEdlinkSnapshotToSupabase,
} from "@/lib/kuliah-storage";
import type { EdlinkStatusSnapshot } from "@/lib/kuliah-types";

const DEFAULT_EDLINK_PATH =
  process.env.KULIAH_STATUS_JSON_PATH ||
  "C:\\Users\\AkaruiShiro\\Documents\\workspace\\Kuliah\\scripts\\edlink_status.json";

function hasValidSyncSecret(request: Request): boolean {
  const expected = process.env.KULIAH_SYNC_SECRET?.trim();
  if (!expected) return false;

  const headerSecret = request.headers.get("x-sync-secret")?.trim();
  if (headerSecret && headerSecret === expected) {
    return true;
  }

  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim() === expected;
  }

  return false;
}

export async function POST(request: Request) {
  const secretAuthorized = hasValidSyncSecret(request);
  const sessionUserId = secretAuthorized ? null : await getAuthorizedUserId();

  if (!secretAuthorized && !sessionUserId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Partial<
      EdlinkStatusSnapshot & { fromFile?: boolean; userId?: string }
    >;

    const targetUserId =
      (secretAuthorized && body.userId ? body.userId : sessionUserId) ||
      getDefaultOwnerEmail();

    let snapshot: EdlinkStatusSnapshot;

    if (Array.isArray(body.courses)) {
      snapshot = body as EdlinkStatusSnapshot;
    } else if (body.fromFile) {
      const resolved = path.resolve(/*turbopackIgnore: true*/ DEFAULT_EDLINK_PATH);
      if (!fs.existsSync(/*turbopackIgnore: true*/ resolved)) {
        return NextResponse.json(
          {
            error: `File edlink_status.json tidak ditemukan di server lokal (${resolved}).`,
          },
          { status: 404 },
        );
      }
      snapshot = JSON.parse(
        fs.readFileSync(/*turbopackIgnore: true*/ resolved, "utf8"),
      ) as EdlinkStatusSnapshot;
    } else {
      return NextResponse.json(
        {
          error:
            "Kirim payload JSON EdlinkStatusSnapshot (dengan array 'courses') atau { fromFile: true }.",
        },
        { status: 400 },
      );
    }

    // Sync into default owner account so weekly/schedule views stay unified
    const syncOwner =
      targetUserId === getDefaultOwnerEmail() ? targetUserId : getDefaultOwnerEmail();
    const result = await syncEdlinkSnapshotToSupabase(snapshot, syncOwner);
    const updatedSnapshot = await loadKuliahSnapshotFromSupabase(targetUserId);

    return NextResponse.json({
      ok: true,
      result,
      snapshot: updatedSnapshot,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Sinkronisasi kuliah gagal.";
    console.error("POST /api/kuliah/sync error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

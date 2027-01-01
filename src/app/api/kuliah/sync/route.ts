import { NextResponse } from "next/server";
import { isEmailAllowed } from "@/lib/allowed-users";
import { getDefaultOwnerEmail } from "@/lib/app-env";
import {
  loadKuliahSnapshotFromSupabase,
  syncEdlinkSnapshotToSupabase,
} from "@/lib/kuliah-storage";
import {
  validateEdlinkSnapshotPayload,
  verifyKuliahSyncOriginAndHost,
  verifyKuliahSyncSecret,
} from "@/lib/kuliah-sync-security";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

function buildSyncHeaders(allowedOrigin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Sync-Secret";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

export async function OPTIONS(request: Request) {
  const originCheck = verifyKuliahSyncOriginAndHost(request.headers);
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: originCheck.error },
      { status: originCheck.status, headers: buildSyncHeaders(null) },
    );
  }
  return new NextResponse(null, {
    status: 204,
    headers: buildSyncHeaders(originCheck.allowedOrigin),
  });
}

export async function GET() {
  return NextResponse.json(
    { error: "Method Not Allowed." },
    { status: 405, headers: { ...buildSyncHeaders(null), Allow: "POST, OPTIONS" } },
  );
}

export async function POST(request: Request) {
  const originCheck = verifyKuliahSyncOriginAndHost(request.headers);
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: originCheck.error },
      { status: originCheck.status, headers: buildSyncHeaders(null) },
    );
  }

  const responseHeaders = buildSyncHeaders(originCheck.allowedOrigin);

  const authResult = verifyKuliahSyncSecret(request.headers);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: responseHeaders },
    );
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "Content-Type harus application/json." },
      { status: 415, headers: { "Cache-Control": "no-store" } },
    );
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload melebihi batas ukuran maksimal." },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Gagal membaca body request." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Payload melebihi batas ukuran maksimal." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Body request bukan JSON yang valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const validation = validateEdlinkSnapshotPayload(parsedBody);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const defaultOwner = getDefaultOwnerEmail();
    const targetUserId = validation.targetUserId ?? defaultOwner;

    if (targetUserId !== defaultOwner && !(await isEmailAllowed(targetUserId))) {
      return NextResponse.json(
        { error: "Target userId tidak terdaftar pada allowlist workspace." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await syncEdlinkSnapshotToSupabase(
      validation.snapshot,
      targetUserId,
    );
    const updatedSnapshot = await loadKuliahSnapshotFromSupabase(targetUserId);

    return NextResponse.json(
      {
        ok: true,
        result,
        snapshot: updatedSnapshot,
      },
      { headers: responseHeaders },
    );
  } catch (error) {
    console.error("POST /api/kuliah/sync error:", error);
    return NextResponse.json(
      { error: "Sinkronisasi kuliah gagal. Periksa log server." },
      { status: 500, headers: responseHeaders },
    );
  }
}

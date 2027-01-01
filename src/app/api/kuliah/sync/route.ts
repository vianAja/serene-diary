import { NextResponse } from "next/server";
import { getDefaultOwnerEmail } from "@/lib/app-env";
import { syncEdlinkSnapshotToSupabase } from "@/lib/kuliah-storage";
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
    headers["Access-Control-Allow-Headers"] =
      "Content-Type, Authorization, X-Sync-Secret";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super("Payload melebihi batas ukuran maksimal.");
    this.name = "PayloadTooLargeError";
  }
}

/**
 * Reads request body incrementally with a hard byte cutoff (F-20),
 * preventing memory exhaustion on chunked requests without Content-Length.
 */
async function readBoundedRequestText(
  request: Request,
  maxBytes: number,
): Promise<string> {
  if (!request.body) {
    return "";
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new PayloadTooLargeError();
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes).toString("utf8");
}

function resolveAllowedSyncTargetEmail(): string {
  const configured = process.env.KULIAH_SYNC_TARGET_EMAIL?.trim().toLowerCase();
  return configured || getDefaultOwnerEmail();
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
      { status: 415, headers: responseHeaders },
    );
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload melebihi batas ukuran maksimal." },
        { status: 413, headers: responseHeaders },
      );
    }
  }

  let rawText: string;
  try {
    rawText = await readBoundedRequestText(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json(
        { error: error.message },
        { status: 413, headers: responseHeaders },
      );
    }
    return NextResponse.json(
      { error: "Gagal membaca body request." },
      { status: 400, headers: responseHeaders },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Body request bukan JSON yang valid." },
      { status: 400, headers: responseHeaders },
    );
  }

  const validation = validateEdlinkSnapshotPayload(parsedBody);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: 400, headers: responseHeaders },
    );
  }

  try {
    // Strictly scope sync target to KULIAH_SYNC_TARGET_EMAIL or default owner (F-08)
    const allowedTargetEmail = resolveAllowedSyncTargetEmail();
    const targetUserId = validation.targetUserId ?? allowedTargetEmail;

    if (targetUserId !== allowedTargetEmail) {
      return NextResponse.json(
        { error: "Target userId tidak diizinkan untuk endpoint sinkronisasi ini." },
        { status: 403, headers: responseHeaders },
      );
    }

    const result = await syncEdlinkSnapshotToSupabase(
      validation.snapshot,
      targetUserId,
    );

    // Return summary result only — do not echo full snapshot payload (F-08)
    return NextResponse.json(
      {
        ok: true,
        result,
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

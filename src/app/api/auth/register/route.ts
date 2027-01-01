import { NextResponse } from "next/server";
import { getDefaultOwnerEmail, isPasswordAuthEnabled } from "@/lib/app-env";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  registerStagingUser,
  verifyStagingRegisterInviteCode,
} from "@/lib/supabase-auth";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!isPasswordAuthEnabled()) {
    return NextResponse.json(
      {
        error:
          "Password authentication is disabled in production mode. Please sign in with Google SSO.",
      },
      { status: 403, headers: NO_STORE },
    );
  }

  let body: {
    username?: string;
    email?: string;
    password?: string;
    fullName?: string;
    inviteCode?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE },
    );
  }

  // Fail-closed gate: require either an authenticated owner session OR a valid STAGING_REGISTER_INVITE_CODE
  const signedInUser = await getAuthorizedUserId();
  const isOwner = Boolean(signedInUser && signedInUser === getDefaultOwnerEmail());
  const providedInviteCode =
    request.headers.get("x-staging-invite-code")?.trim() ||
    (typeof body.inviteCode === "string" ? body.inviteCode.trim() : "");

  if (!isOwner && !verifyStagingRegisterInviteCode(providedInviteCode)) {
    return NextResponse.json(
      {
        error:
          "Registrasi staging membutuhkan sesi owner atau STAGING_REGISTER_INVITE_CODE yang valid.",
      },
      { status: 403, headers: NO_STORE },
    );
  }

  try {
    const user = await registerStagingUser({
      username: body.username ?? "",
      email: body.email,
      password: body.password ?? "",
      fullName: body.fullName,
    });

    return NextResponse.json(
      {
        ok: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          name: user.name,
        },
      },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mendaftarkan akun staging.";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: NO_STORE },
    );
  }
}

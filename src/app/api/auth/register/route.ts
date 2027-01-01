import { NextResponse } from "next/server";
import { isPasswordAuthEnabled } from "@/lib/app-env";
import { registerStagingUser } from "@/lib/supabase-auth";

export async function POST(request: Request) {
  if (!isPasswordAuthEnabled()) {
    return NextResponse.json(
      {
        error:
          "Password authentication is disabled in production mode. Please sign in with Google SSO.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: {
    username?: string;
    email?: string;
    password?: string;
    fullName?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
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
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mendaftarkan akun staging.";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}

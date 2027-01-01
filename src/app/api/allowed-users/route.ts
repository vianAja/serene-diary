import { NextResponse } from "next/server";
import {
  addAllowedUser,
  listAllowedUsers,
  setAllowedUserActive,
} from "@/lib/allowed-users";
import { getDefaultOwnerEmail } from "@/lib/app-env";
import { getAuthorizedUserId } from "@/lib/authorized-user";

export const dynamic = "force-dynamic";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO_STORE = { "Cache-Control": "no-store" };

async function requireOwnerUserId(): Promise<
  { ok: true; userId: string } | { ok: false; response: NextResponse }
> {
  const userId = await getAuthorizedUserId();
  if (!userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE }),
    };
  }
  if (userId !== getDefaultOwnerEmail()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: Owner access required." },
        { status: 403, headers: NO_STORE },
      ),
    };
  }
  return { ok: true, userId };
}

export async function GET() {
  const auth = await requireOwnerUserId();
  if (!auth.ok) return auth.response;

  const users = await listAllowedUsers();
  return NextResponse.json({ users }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const auth = await requireOwnerUserId();
  if (!auth.ok) return auth.response;

  let body: { email?: unknown };
  try {
    body = (await request.json()) as { email?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
  }

  const users = await addAllowedUser(email);
  return NextResponse.json(
    { users },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const auth = await requireOwnerUserId();
  if (!auth.ok) return auth.response;

  let body: { id?: unknown; isActive?: unknown };
  try {
    body = (await request.json()) as { id?: unknown; isActive?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (typeof body.id !== "string" || !body.id.trim() || typeof body.isActive !== "boolean") {
    return NextResponse.json(
      { error: "id and isActive are required." },
      { status: 400 },
    );
  }

  if (body.isActive === false) {
    const existing = await listAllowedUsers();
    const target = existing.find((item) => item.id === body.id);
    if (target && target.email.toLowerCase() === getDefaultOwnerEmail()) {
      return NextResponse.json(
        { error: "Default owner account cannot be deactivated." },
        { status: 400 },
      );
    }
  }

  const users = await setAllowedUserActive(body.id, body.isActive);
  return NextResponse.json({ users }, { headers: { "Cache-Control": "no-store" } });
}

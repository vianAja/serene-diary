import crypto from "node:crypto";
import { isEmailAllowed } from "@/lib/allowed-users";
import { getDefaultOwnerEmail, isPasswordAuthEnabled } from "@/lib/app-env";
import {
  createSupabaseAuthClient,
  getSupabaseAdmin,
} from "@/lib/supabase/server";

const STAGING_EMAIL_DOMAIN = "stg.serenediary.local";

const INVITE_CODE_PLACEHOLDER_RE =
  /^(?:replace-with-|your-|example-)|placeholder|changeme/i;

export function verifyStagingRegisterInviteCode(
  provided: string | undefined | null,
  configured: string | undefined = process.env.STAGING_REGISTER_INVITE_CODE,
): boolean {
  const expected = configured?.trim() ?? "";
  const candidate = provided?.trim() ?? "";
  if (
    !expected ||
    expected.length < 12 ||
    INVITE_CODE_PLACEHOLDER_RE.test(expected) ||
    !candidate
  ) {
    return false;
  }

  const providedDigest = crypto.createHash("sha256").update(candidate, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export type StagingAuthUser = {
  id: string;
  email: string;
  name: string;
  username: string;
};

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/i.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function buildFallbackStagingEmail(username: string): string {
  const sanitized = normalizeUsername(username).replace(/[^a-z0-9._-]/g, "");
  return `${sanitized}@${STAGING_EMAIL_DOMAIN}`;
}

/**
 * Resolves a username or email identifier to a Supabase Auth email address.
 */
export async function resolveStagingLoginEmail(
  identifier: string,
): Promise<{ email: string; matchedUsername?: string } | null> {
  const trimmed = identifier.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.includes("@")) {
    return { email: trimmed.toLowerCase() };
  }

  const normalizedUsername = normalizeUsername(trimmed);
  const admin = getSupabaseAdmin();
  if (!admin) {
    return {
      email: buildFallbackStagingEmail(normalizedUsername),
      matchedUsername: normalizedUsername,
    };
  }

  // 1. Check user_profiles table if it exists in Supabase
  try {
    const { data, error } = await admin
      .from("user_profiles")
      .select("email, username")
      .eq("username", normalizedUsername)
      .limit(1);

    if (!error && data && data.length > 0 && data[0].email) {
      return {
        email: String(data[0].email).toLowerCase(),
        matchedUsername: String(data[0].username),
      };
    }
  } catch {
    // Ignore if user_profiles table is not migrated yet
  }

  // 2. Lookup in Supabase Auth users metadata or email local-part
  try {
    const { data, error } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });

    if (!error && data?.users) {
      const byMeta = data.users.find((user) => {
        const metaUsername =
          typeof user.user_metadata?.username === "string"
            ? user.user_metadata.username.trim().toLowerCase()
            : "";
        return metaUsername === normalizedUsername;
      });
      if (byMeta?.email) {
        return {
          email: byMeta.email.toLowerCase(),
          matchedUsername: normalizedUsername,
        };
      }

      const byLocalPart = data.users.find((user) => {
        const localPart = user.email?.split("@")[0]?.toLowerCase() ?? "";
        return localPart === normalizedUsername;
      });
      if (byLocalPart?.email) {
        return {
          email: byLocalPart.email.toLowerCase(),
          matchedUsername: normalizedUsername,
        };
      }
    }
  } catch (error) {
    console.error("resolveStagingLoginEmail listUsers error:", error);
  }

  return {
    email: buildFallbackStagingEmail(normalizedUsername),
    matchedUsername: normalizedUsername,
  };
}

export async function authenticateWithSupabasePassword(
  identifier: string,
  password: string,
): Promise<StagingAuthUser> {
  if (!isPasswordAuthEnabled()) {
    throw new Error(
      "Login username/password hanya tersedia pada mode staging (stg). Gunakan Google SSO.",
    );
  }

  const trimmedIdentifier = identifier.trim();
  if (!trimmedIdentifier || !password) {
    throw new Error("Username/email dan password wajib diisi.");
  }

  const resolved = await resolveStagingLoginEmail(trimmedIdentifier);
  if (!resolved) {
    throw new Error("Masukkan username atau email yang valid.");
  }

  const authClient = createSupabaseAuthClient();
  if (!authClient) {
    throw new Error(
      "Konfigurasi Supabase belum lengkap. Periksa SUPABASE_URL dan SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  const { data, error } = await authClient.auth.signInWithPassword({
    email: resolved.email,
    password,
  });

  if (error || !data.user || !data.user.email) {
    throw new Error("Username/email atau password salah.");
  }

  const email = data.user.email.toLowerCase();
  const username =
    typeof data.user.user_metadata?.username === "string" &&
    data.user.user_metadata.username.trim()
      ? data.user.user_metadata.username.trim()
      : resolved.matchedUsername || email.split("@")[0];
  const fullName =
    typeof data.user.user_metadata?.full_name === "string" &&
    data.user.user_metadata.full_name.trim()
      ? data.user.user_metadata.full_name.trim()
      : username;

  return {
    id: data.user.id,
    email,
    name: fullName,
    username,
  };
}

export async function registerStagingUser(input: {
  username: string;
  email?: string;
  password: string;
  fullName?: string;
}): Promise<StagingAuthUser> {
  if (!isPasswordAuthEnabled()) {
    throw new Error(
      "Registrasi akun username/password dinonaktifkan pada mode production (prod). Gunakan Google SSO.",
    );
  }

  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) {
    throw new Error(
      "Username harus 3–32 karakter (huruf, angka, titik, underscore, atau tanda hubung).",
    );
  }

  if (!input.password || input.password.length < 6) {
    throw new Error("Password minimal 6 karakter.");
  }

  const rawEmail = input.email?.trim().toLowerCase() ?? "";
  if (rawEmail && !isValidEmail(rawEmail)) {
    throw new Error("Format email tidak valid.");
  }

  const email = rawEmail || buildFallbackStagingEmail(username);
  const fullName = input.fullName?.trim() || username;

  // Prevent account pre-hijacking of owner or already-allowlisted workspace accounts
  if (email === getDefaultOwnerEmail() || (await isEmailAllowed(email))) {
    throw new Error("Email ini tidak dapat didaftarkan melalui registrasi staging.");
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error(
      "Konfigurasi Supabase Admin belum lengkap (SUPABASE_URL / SUPABASE_SECRET_KEY).",
    );
  }

  // Check if username is already taken
  const existingUsers = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (existingUsers.data?.users) {
    const duplicateUsername = existingUsers.data.users.find((u) => {
      const metaUsername =
        typeof u.user_metadata?.username === "string"
          ? u.user_metadata.username.trim().toLowerCase()
          : "";
      return metaUsername === username;
    });

    if (duplicateUsername) {
      throw new Error("Username sudah digunakan. Silakan pilih username lain atau langsung login.");
    }

    const duplicateEmail = existingUsers.data.users.find(
      (u) => u.email?.toLowerCase() === email,
    );
    if (duplicateEmail) {
      throw new Error("Email sudah terdaftar. Silakan login dengan akun tersebut.");
    }
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      username,
      full_name: fullName,
      environment: "stg",
    },
  });

  if (error || !data.user || !data.user.email) {
    throw new Error(error?.message || "Gagal membuat akun di Supabase Auth.");
  }

  // Best-effort mirror to user_profiles if table exists
  try {
    const now = new Date().toISOString();
    await admin.from("user_profiles").upsert(
      {
        id: data.user.id,
        email,
        username,
        full_name: fullName,
        created_at: now,
        updated_at: now,
      },
      { onConflict: "email" },
    );
  } catch {
    // Ignore when user_profiles table has not been migrated yet
  }

  // Do NOT automatically grant workspace allowlist access on staging registration.
  // Owner must explicitly approve accounts via /api/allowed-users if needed.
  return {
    id: data.user.id,
    email,
    name: fullName,
    username,
  };
}

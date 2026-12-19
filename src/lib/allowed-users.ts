import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { allowedUsers } from "@/lib/db/schema";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getDefaultOwnerEmail } from "@/lib/app-env";

export type AllowedUserItem = {
  id: string;
  email: string;
  isActive: boolean;
};

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function ensureDefaultAllowedEmail() {
  const defaultEmail = normalizeEmail(getDefaultOwnerEmail());
  if (!defaultEmail) {
    return;
  }

  try {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase
        .from("allowed_users")
        .select("id")
        .eq("email", defaultEmail)
        .limit(1);

      if (!error && (!data || data.length === 0)) {
        const now = new Date().toISOString();
        await supabase.from("allowed_users").insert({
          id: `allowed-${crypto.randomUUID()}`,
          email: defaultEmail,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
      }
      return;
    }

    const db = getDb();
    if (!db) {
      return;
    }

    const existing = await db
      .select()
      .from(allowedUsers)
      .where(eq(allowedUsers.email, defaultEmail))
      .limit(1);

    if (existing.length > 0) {
      return;
    }

    const now = new Date();
    await db.insert(allowedUsers).values({
      id: `allowed-${crypto.randomUUID()}`,
      email: defaultEmail,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    console.error("ensureDefaultAllowedEmail error:", error);
  }
}

export async function isEmailAllowed(email: string): Promise<boolean> {
  const targetEmail = normalizeEmail(email);
  const defaultEmail = normalizeEmail(getDefaultOwnerEmail());

  if (!targetEmail) {
    return false;
  }

  try {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await ensureDefaultAllowedEmail();
      const { data, error } = await supabase
        .from("allowed_users")
        .select("id")
        .eq("email", targetEmail)
        .eq("is_active", true)
        .limit(1);

      if (error) {
        console.error("isEmailAllowed Supabase error:", error.message);
        return targetEmail === defaultEmail;
      }

      return Boolean(data && data.length > 0);
    }

    const db = getDb();
    if (!db) {
      return targetEmail === defaultEmail;
    }

    await ensureDefaultAllowedEmail();

    const match = await db
      .select()
      .from(allowedUsers)
      .where(and(eq(allowedUsers.email, targetEmail), eq(allowedUsers.isActive, true)))
      .limit(1);

    return match.length > 0;
  } catch (error) {
    console.error("isEmailAllowed error:", error);
    return targetEmail === defaultEmail;
  }
}

export async function listAllowedUsers(): Promise<AllowedUserItem[]> {
  const defaultEmail = normalizeEmail(getDefaultOwnerEmail());

  try {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await ensureDefaultAllowedEmail();
      const { data, error } = await supabase
        .from("allowed_users")
        .select("id, email, is_active")
        .order("email", { ascending: true });

      if (error) {
        console.error("listAllowedUsers Supabase error:", error.message);
      } else if (data) {
        return data.map((row) => ({
          id: row.id as string,
          email: row.email as string,
          isActive: Boolean(row.is_active),
        }));
      }
    }

    const db = getDb();
    if (!db) {
      return defaultEmail
        ? [
            {
              id: "allowed-default",
              email: defaultEmail,
              isActive: true,
            },
          ]
        : [];
    }

    await ensureDefaultAllowedEmail();

    return db
      .select({
        id: allowedUsers.id,
        email: allowedUsers.email,
        isActive: allowedUsers.isActive,
      })
      .from(allowedUsers)
      .orderBy(asc(allowedUsers.email));
  } catch (error) {
    console.error("listAllowedUsers error:", error);
    return defaultEmail
      ? [{ id: "allowed-default", email: defaultEmail, isActive: true }]
      : [];
  }
}

export async function addAllowedUser(email: string): Promise<AllowedUserItem[]> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    return listAllowedUsers();
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const now = new Date().toISOString();
    const { data: existing } = await supabase
      .from("allowed_users")
      .select("id")
      .eq("email", normalizedEmail)
      .limit(1);

    if (existing && existing.length > 0) {
      await supabase
        .from("allowed_users")
        .update({ is_active: true, updated_at: now })
        .eq("id", existing[0].id);
    } else {
      await supabase.from("allowed_users").insert({
        id: `allowed-${crypto.randomUUID()}`,
        email: normalizedEmail,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }

    return listAllowedUsers();
  }

  const db = getDb();
  if (!db) {
    return listAllowedUsers();
  }

  const now = new Date();
  const existing = await db
    .select()
    .from(allowedUsers)
    .where(eq(allowedUsers.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(allowedUsers)
      .set({ isActive: true, updatedAt: now })
      .where(eq(allowedUsers.id, existing[0].id));
  } else {
    await db.insert(allowedUsers).values({
      id: `allowed-${crypto.randomUUID()}`,
      email: normalizedEmail,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  return listAllowedUsers();
}

export async function setAllowedUserActive(
  id: string,
  isActive: boolean,
): Promise<AllowedUserItem[]> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase
      .from("allowed_users")
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq("id", id);

    return listAllowedUsers();
  }

  const db = getDb();
  if (!db) {
    return listAllowedUsers();
  }

  await db
    .update(allowedUsers)
    .set({ isActive, updatedAt: new Date() })
    .where(eq(allowedUsers.id, id));

  return listAllowedUsers();
}

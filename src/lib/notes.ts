import { and, desc, eq, or } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { notes } from "@/lib/db/schema";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import crypto from "crypto";

export type NoteVisibility = "public" | "authenticated" | "private";

export function isNoteVisibility(value: unknown): value is NoteVisibility {
  return value === "public" || value === "authenticated" || value === "private";
}

export class NoteStorageError extends Error {
  constructor() {
    super(
      "Catatan belum dapat disimpan. Periksa koneksi Supabase (SUPABASE_URL & SUPABASE_SECRET_KEY) dan pastikan tabel notes tersedia.",
    );
    this.name = "NoteStorageError";
  }
}

export class NoteForbiddenError extends Error {
  constructor(message = "Forbidden: You do not have permission to modify this note.") {
    super(message);
    this.name = "NoteForbiddenError";
  }
}

export class NoteNotFoundError extends Error {
  constructor(message = "Note not found.") {
    super(message);
    this.name = "NoteNotFoundError";
  }
}

export function escapePostgrestFilterValue(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}"`;
}

export interface NoteItem {
  id: string;
  userId: string;
  authorEmail: string;
  authorName: string | null;
  title: string;
  content: string;
  category: string;
  visibility: NoteVisibility;
  shareToken: string | null;
  shareEnabled: boolean;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicSharedNote {
  title: string;
  content: string;
  category: string;
  authorName: string;
  createdAt: Date;
  updatedAt: Date;
}

const PUBLIC_SHARE_TOKEN_RE = /^sh_[A-Za-z0-9_-]{24,64}$/;

/**
 * Generates a cryptographically unguessable public share token (192 bits entropy).
 */
export function generatePublicShareToken(): string {
  return `sh_${crypto.randomBytes(24).toString("base64url")}`;
}

export function isValidPublicShareToken(token: unknown): token is string {
  return typeof token === "string" && PUBLIC_SHARE_TOKEN_RE.test(token.trim());
}

/**
 * Keeps shareEnabled & shareToken strictly synchronized when visibility changes (F-03).
 * Changing visibility to private/authenticated immediately revokes any public share token.
 */
export function resolveNoteShareStateOnVisibilityChange(
  current: {
    visibility: NoteVisibility;
    shareEnabled: boolean;
    shareToken: string | null;
  },
  nextVisibility: NoteVisibility | undefined,
): { shareEnabled: boolean; shareToken: string | null } {
  if (nextVisibility === undefined) {
    return {
      shareEnabled: current.shareEnabled,
      shareToken: current.shareToken,
    };
  }
  if (nextVisibility === "public") {
    return {
      shareEnabled: true,
      shareToken: current.shareToken || generatePublicShareToken(),
    };
  }
  return {
    shareEnabled: false,
    shareToken: null,
  };
}

/**
 * Strips shareToken from notes returned to non-owners (F-15).
 */
export function sanitizeNoteForViewer(
  note: NoteItem,
  viewerEmail: string | null,
): NoteItem {
  const isOwner =
    viewerEmail !== null &&
    note.authorEmail.toLowerCase() === viewerEmail.trim().toLowerCase();
  if (isOwner) {
    return note;
  }
  return {
    ...note,
    shareToken: null,
  };
}

function mapSupabaseNote(row: Record<string, unknown>): NoteItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    authorEmail: String(row.author_email),
    authorName: row.author_name ? String(row.author_name) : null,
    title: String(row.title),
    content: String(row.content ?? ""),
    category: String(row.category ?? "General"),
    visibility: (row.visibility as NoteVisibility) || "private",
    shareToken: row.share_token ? String(row.share_token) : null,
    shareEnabled: Boolean(row.share_enabled),
    isPinned: Boolean(row.is_pinned),
    createdAt: new Date(String(row.created_at)),
    updatedAt: new Date(String(row.updated_at)),
  };
}

export function generateRandomNoteId(): string {
  const chars = "23456789abcdefghjkmnpqrstuvwxyz";
  let randomStr = "";
  const bytes = crypto.randomBytes(12);
  for (let i = 0; i < 12; i++) {
    randomStr += chars[bytes[i] % chars.length];
  }
  return `nt_${randomStr}`;
}

export async function getNotesForUser(viewerEmail: string | null): Promise<NoteItem[]> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    let query = supabase
      .from("notes")
      .select("*")
      .order("is_pinned", { ascending: false })
      .order("updated_at", { ascending: false });

    if (!viewerEmail) {
      query = query.eq("visibility", "public");
    } else {
      const normalized = viewerEmail.trim().toLowerCase();
      query = query.or(
        `author_email.eq.${escapePostgrestFilterValue(normalized)},visibility.eq.public,visibility.eq.authenticated`,
      );
    }

    const { data, error } = await query;
    if (error) {
      console.error("getNotesForUser Supabase error:", error.message);
      throw new NoteStorageError();
    }

    return (data ?? []).map((row) =>
      sanitizeNoteForViewer(mapSupabaseNote(row as Record<string, unknown>), viewerEmail),
    );
  }

  const db = getDb();
  if (db) {
    try {
      if (!viewerEmail) {
        const rows = await db
          .select()
          .from(notes)
          .where(eq(notes.visibility, "public"))
          .orderBy(desc(notes.isPinned), desc(notes.updatedAt));
        return rows.map((r) =>
          sanitizeNoteForViewer(
            {
              ...r,
              visibility: r.visibility as NoteVisibility,
            },
            null,
          ),
        );
      }

      const rows = await db
        .select()
        .from(notes)
        .where(
          or(
            eq(notes.authorEmail, viewerEmail.toLowerCase()),
            eq(notes.visibility, "public"),
            eq(notes.visibility, "authenticated"),
          ),
        )
        .orderBy(desc(notes.isPinned), desc(notes.updatedAt));

      return rows.map((r) =>
        sanitizeNoteForViewer(
          {
            ...r,
            visibility: r.visibility as NoteVisibility,
          },
          viewerEmail,
        ),
      );
    } catch (err) {
      console.error("getNotesForUser DB error:", err);
      throw new NoteStorageError();
    }
  }

  return [];
}

export interface NoteAccessResult {
  note: NoteItem | null;
  canView: boolean;
  canEdit: boolean;
  role: "owner" | "member" | "public_viewer" | "unauthorized";
}

export async function getNoteById(
  id: string,
  viewerEmail: string | null,
): Promise<NoteAccessResult> {
  let note: NoteItem | null = null;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("notes")
      .select("*")
      .eq("id", id)
      .limit(1);

    if (error) {
      console.error("getNoteById Supabase error:", error.message);
      throw new NoteStorageError();
    }

    if (data && data.length > 0) {
      note = mapSupabaseNote(data[0] as Record<string, unknown>);
    }
  } else {
    const db = getDb();
    if (db) {
      try {
        const rows = await db.select().from(notes).where(eq(notes.id, id)).limit(1);
        if (rows.length > 0) {
          const r = rows[0];
          note = {
            ...r,
            visibility: r.visibility as NoteVisibility,
          };
        }
      } catch (err) {
        console.error("getNoteById DB error:", err);
        throw new NoteStorageError();
      }
    }
  }

  if (!note) {
    return { note: null, canView: false, canEdit: false, role: "unauthorized" };
  }

  const isOwner =
    viewerEmail !== null &&
    note.authorEmail.toLowerCase() === viewerEmail.toLowerCase();

  if (isOwner) {
    return { note, canView: true, canEdit: true, role: "owner" };
  }

  if (note.visibility === "public") {
    return {
      note: sanitizeNoteForViewer(note, viewerEmail),
      canView: true,
      canEdit: false,
      role: viewerEmail ? "member" : "public_viewer",
    };
  }

  if (note.visibility === "authenticated") {
    if (viewerEmail) {
      return {
        note: sanitizeNoteForViewer(note, viewerEmail),
        canView: true,
        canEdit: false,
        role: "member",
      };
    }
    return { note: null, canView: false, canEdit: false, role: "unauthorized" };
  }

  return { note: null, canView: false, canEdit: false, role: "unauthorized" };
}

export async function createNote(params: {
  userId: string;
  authorEmail: string;
  authorName?: string;
  title: string;
  content: string;
  category?: string;
  visibility?: NoteVisibility;
  isPinned?: boolean;
}): Promise<NoteItem> {
  const id = generateRandomNoteId();
  const now = new Date();

  const normalizedUserId = params.userId.trim().toLowerCase();
  const normalizedAuthorEmail = params.authorEmail.trim().toLowerCase();

  const newNote: NoteItem = {
    id,
    userId: normalizedUserId,
    authorEmail: normalizedAuthorEmail,
    authorName: params.authorName?.trim() || normalizedAuthorEmail.split("@")[0],
    title: params.title.trim() || "Untitled Note",
    content: params.content || "",
    category: params.category?.trim() || "General",
    visibility: params.visibility || "private",
    shareToken: params.visibility === "public" ? generatePublicShareToken() : null,
    shareEnabled: params.visibility === "public",
    isPinned: params.isPinned ?? false,
    createdAt: now,
    updatedAt: now,
  };

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const baseInsert = {
      id: newNote.id,
      user_id: newNote.userId,
      author_email: newNote.authorEmail,
      author_name: newNote.authorName,
      title: newNote.title,
      content: newNote.content,
      category: newNote.category,
      visibility: newNote.visibility,
      is_pinned: newNote.isPinned,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };

    let { data, error } = await supabase
      .from("notes")
      .insert({
        ...baseInsert,
        share_token: newNote.shareToken,
        share_enabled: newNote.shareEnabled,
      })
      .select("*")
      .single();

    // Graceful fallback if 20261220 migration has not been applied to staging DB yet
    if (error && /share_token|share_enabled/i.test(error.message)) {
      const retry = await supabase
        .from("notes")
        .insert(baseInsert)
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      console.error("createNote Supabase error:", error?.message ?? "No row returned");
      throw new NoteStorageError();
    }

    return mapSupabaseNote(data as Record<string, unknown>);
  }

  const db = getDb();
  if (!db) {
    throw new NoteStorageError();
  }

  try {
    await db.insert(notes).values({
      id: newNote.id,
      userId: newNote.userId,
      authorEmail: newNote.authorEmail,
      authorName: newNote.authorName,
      title: newNote.title,
      content: newNote.content,
      category: newNote.category,
      visibility: newNote.visibility,
      shareToken: newNote.shareToken,
      shareEnabled: newNote.shareEnabled,
      isPinned: newNote.isPinned,
      createdAt: newNote.createdAt,
      updatedAt: newNote.updatedAt,
    });
    return newNote;
  } catch (err) {
    console.error("createNote DB error:", err);
    throw new NoteStorageError();
  }
}

export async function updateNote(
  id: string,
  params: {
    title?: string;
    content?: string;
    category?: string;
    visibility?: NoteVisibility;
    isPinned?: boolean;
  },
  viewerEmail: string,
): Promise<NoteItem> {
  const access = await getNoteById(id, viewerEmail);
  if (!access.canEdit || !access.note) {
    throw new NoteForbiddenError(
      "Forbidden: You do not have permission to edit this note.",
    );
  }

  const now = new Date();
  const nextVisibility =
    params.visibility !== undefined ? params.visibility : access.note.visibility;
  const shareSync = resolveNoteShareStateOnVisibilityChange(
    {
      visibility: access.note.visibility,
      shareEnabled: access.note.shareEnabled,
      shareToken: access.note.shareToken,
    },
    params.visibility,
  );

  const updatedNote: NoteItem = {
    ...access.note,
    title:
      params.title !== undefined
        ? params.title.trim() || "Untitled Note"
        : access.note.title,
    content: params.content !== undefined ? params.content : access.note.content,
    category:
      params.category !== undefined
        ? params.category.trim() || "General"
        : access.note.category,
    visibility: nextVisibility,
    shareEnabled: shareSync.shareEnabled,
    shareToken: shareSync.shareToken,
    isPinned:
      params.isPinned !== undefined ? params.isPinned : access.note.isPinned,
    updatedAt: now,
  };

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const baseUpdate = {
      title: updatedNote.title,
      content: updatedNote.content,
      category: updatedNote.category,
      visibility: updatedNote.visibility,
      is_pinned: updatedNote.isPinned,
      updated_at: now.toISOString(),
    };

    let { data, error } = await supabase
      .from("notes")
      .update({
        ...baseUpdate,
        share_enabled: updatedNote.shareEnabled,
        share_token: updatedNote.shareToken,
      })
      .eq("id", id)
      .eq("author_email", access.note.authorEmail)
      .select("*")
      .limit(1);

    if (error && /share_token|share_enabled/i.test(error.message)) {
      const retry = await supabase
        .from("notes")
        .update(baseUpdate)
        .eq("id", id)
        .eq("author_email", access.note.authorEmail)
        .select("*")
        .limit(1);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error("updateNote Supabase error:", error.message);
      throw new NoteStorageError();
    }
    if (!data || !data[0]) {
      throw new NoteNotFoundError();
    }
    return mapSupabaseNote(data[0] as Record<string, unknown>);
  }

  const db = getDb();
  if (!db) {
    throw new NoteStorageError();
  }

  try {
    const rows = await db
      .update(notes)
      .set({
        title: updatedNote.title,
        content: updatedNote.content,
        category: updatedNote.category,
        visibility: updatedNote.visibility,
        shareEnabled: updatedNote.shareEnabled,
        shareToken: updatedNote.shareToken,
        isPinned: updatedNote.isPinned,
        updatedAt: updatedNote.updatedAt,
      })
      .where(and(eq(notes.id, id), eq(notes.authorEmail, access.note.authorEmail)))
      .returning();
    if (!rows[0]) {
      throw new NoteNotFoundError();
    }
    return { ...rows[0], visibility: rows[0].visibility as NoteVisibility };
  } catch (err) {
    if (err instanceof NoteNotFoundError) throw err;
    console.error("updateNote DB error:", err);
    throw new NoteStorageError();
  }
}

export async function deleteNote(id: string, viewerEmail: string): Promise<boolean> {
  const access = await getNoteById(id, viewerEmail);
  if (!access.canEdit || !access.note) {
    throw new NoteForbiddenError(
      "Forbidden: You do not have permission to delete this note.",
    );
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("notes")
      .delete()
      .eq("id", id)
      .eq("author_email", access.note.authorEmail)
      .select("id");

    if (error) {
      console.error("deleteNote Supabase error:", error.message);
      throw new NoteStorageError();
    }
    if (!data || data.length === 0) {
      throw new NoteNotFoundError();
    }
    return true;
  }

  const db = getDb();
  if (!db) {
    throw new NoteStorageError();
  }

  try {
    const rows = await db
      .delete(notes)
      .where(and(eq(notes.id, id), eq(notes.authorEmail, access.note.authorEmail)))
      .returning({ id: notes.id });
    if (!rows.length) throw new NoteNotFoundError();
    return true;
  } catch (err) {
    if (err instanceof NoteNotFoundError) throw err;
    console.error("deleteNote DB error:", err);
    throw new NoteStorageError();
  }
}

/**
 * Loads a read-only public note strictly by its cryptographic share token.
 * Never returns private/non-shared notes and never exposes author email or internal IDs.
 */
export async function getPublicNoteByShareToken(
  rawToken: string,
): Promise<PublicSharedNote | null> {
  const token = rawToken.trim();
  if (!isValidPublicShareToken(token)) {
    return null;
  }

  let matched: NoteItem | null = null;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("notes")
      .select("*")
      .eq("share_token", token)
      .eq("share_enabled", true)
      .eq("visibility", "public")
      .limit(1);

    if (error) {
      if (/share_token|share_enabled/i.test(error.message)) {
        return null;
      }
      console.error("getPublicNoteByShareToken Supabase error:", error.message);
      throw new NoteStorageError();
    }

    if (data && data.length > 0) {
      matched = mapSupabaseNote(data[0] as Record<string, unknown>);
    }
  } else {
    const db = getDb();
    if (db) {
      try {
        const rows = await db
          .select()
          .from(notes)
          .where(
            and(
              eq(notes.shareToken, token),
              eq(notes.shareEnabled, true),
              eq(notes.visibility, "public"),
            ),
          )
          .limit(1);
        if (rows[0]) {
          matched = {
            ...rows[0],
            visibility: rows[0].visibility as NoteVisibility,
          };
        }
      } catch (err) {
        console.error("getPublicNoteByShareToken DB error:", err);
        throw new NoteStorageError();
      }
    }
  }

  if (
    !matched ||
    !matched.shareEnabled ||
    matched.visibility !== "public" ||
    matched.shareToken !== token
  ) {
    return null;
  }

  return {
    title: matched.title,
    content: matched.content,
    category: matched.category,
    authorName: matched.authorName || "SereneDiary Author",
    createdAt: matched.createdAt,
    updatedAt: matched.updatedAt,
  };
}

/**
 * Enables, disables, or rotates a note's cryptographic public share link.
 * Strictly requires the authenticated note owner.
 */
export async function setNotePublicShare(
  id: string,
  options: { enabled: boolean; rotate?: boolean },
  viewerEmail: string,
): Promise<NoteItem> {
  const access = await getNoteById(id, viewerEmail);
  if (!access.canEdit || !access.note) {
    throw new NoteForbiddenError(
      "Forbidden: You do not have permission to change sharing for this note.",
    );
  }

  const nextEnabled = Boolean(options.enabled);
  const nextToken = nextEnabled
    ? options.rotate || !access.note.shareToken
      ? generatePublicShareToken()
      : access.note.shareToken
    : access.note.shareToken;
  const nextVisibility: NoteVisibility = nextEnabled
    ? "public"
    : access.note.visibility === "public"
      ? "private"
      : access.note.visibility;
  const now = new Date();

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("notes")
      .update({
        share_enabled: nextEnabled,
        share_token: nextToken,
        visibility: nextVisibility,
        updated_at: now.toISOString(),
      })
      .eq("id", id)
      .eq("author_email", access.note.authorEmail)
      .select("*")
      .limit(1);

    if (error) {
      console.error("setNotePublicShare Supabase error:", error.message);
      throw new NoteStorageError();
    }
    if (!data || !data[0]) {
      throw new NoteNotFoundError();
    }
    return mapSupabaseNote(data[0] as Record<string, unknown>);
  }

  const db = getDb();
  if (!db) {
    throw new NoteStorageError();
  }

  try {
    const rows = await db
      .update(notes)
      .set({
        shareEnabled: nextEnabled,
        shareToken: nextToken,
        visibility: nextVisibility,
        updatedAt: now,
      })
      .where(and(eq(notes.id, id), eq(notes.authorEmail, access.note.authorEmail)))
      .returning();
    if (!rows[0]) {
      throw new NoteNotFoundError();
    }
    return {
      ...rows[0],
      visibility: rows[0].visibility as NoteVisibility,
    };
  } catch (err) {
    if (err instanceof NoteNotFoundError) throw err;
    console.error("setNotePublicShare DB error:", err);
    throw new NoteStorageError();
  }
}

import { and, eq, inArray, or } from "drizzle-orm";
import { getJakartaWeekDatesMondayToSunday } from "@/lib/date-utils";
import { getDb } from "@/lib/db/client";
import { checklistEntries, dailyChecklists } from "@/lib/db/schema";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export type ChecklistEntryRow = typeof checklistEntries.$inferSelect;

async function getOrCreateDailyChecklistSupabase(
  userId: string,
  checklistDate: string,
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data: existing, error } = await supabase
    .from("daily_checklists")
    .select("id, user_id, checklist_date, progress, note")
    .eq("user_id", userId)
    .eq("checklist_date", checklistDate)
    .limit(1);

  if (!error && existing && existing.length > 0) {
    return {
      id: existing[0].id as string,
      userId: existing[0].user_id as string,
      checklistDate: existing[0].checklist_date as string,
      progress: Number(existing[0].progress ?? 0),
      note: (existing[0].note as string) ?? "",
    };
  }

  const id = `checklist-${userId}-${checklistDate}`;
  const now = new Date().toISOString();

  const { error: upsertError } = await supabase.from("daily_checklists").upsert(
    {
      id,
      user_id: userId,
      checklist_date: checklistDate,
      title: `Daily Checklist ${checklistDate}`,
      progress: 0,
      note: "",
      created_at: now,
      updated_at: now,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );

  if (upsertError) {
    console.error("getOrCreateDailyChecklistSupabase upsert error:", upsertError.message);
  }

  const { data: reloaded } = await supabase
    .from("daily_checklists")
    .select("id, user_id, checklist_date, progress, note")
    .eq("user_id", userId)
    .eq("checklist_date", checklistDate)
    .limit(1);

  if (reloaded && reloaded.length > 0) {
    return {
      id: reloaded[0].id as string,
      userId: reloaded[0].user_id as string,
      checklistDate: reloaded[0].checklist_date as string,
      progress: Number(reloaded[0].progress ?? 0),
      note: (reloaded[0].note as string) ?? "",
    };
  }

  return { id, userId, checklistDate, progress: 0, note: "" };
}

// Get or create today's daily checklist record for a user (Drizzle fallback)
async function getOrCreateDailyChecklist(userId: string, checklistDate: string) {
  const db = getDb();
  if (!db) return null;

  try {
    const existing = await db
      .select()
      .from(dailyChecklists)
      .where(
        and(
          eq(dailyChecklists.userId, userId),
          eq(dailyChecklists.checklistDate, checklistDate),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    const id = `checklist-${userId}-${checklistDate}`;
    const now = new Date();

    await db.insert(dailyChecklists).values({
      id,
      userId,
      checklistDate,
      title: `Daily Checklist ${checklistDate}`,
      progress: 0,
      note: "",
      createdAt: now,
      updatedAt: now,
    });

    return { id, userId, checklistDate, progress: 0, note: "" };
  } catch (err) {
    console.error("getOrCreateDailyChecklist error, retrying select:", err);
    const retry = await db
      .select()
      .from(dailyChecklists)
      .where(
        and(
          eq(dailyChecklists.userId, userId),
          eq(dailyChecklists.checklistDate, checklistDate),
        ),
      )
      .limit(1);
    return retry[0] ?? null;
  }
}

// Load all checklist entries for a given date (returns a map of entryKey -> completed)
export async function loadDailyEntries(
  userId: string,
  checklistDate: string,
): Promise<Record<string, boolean>> {
  try {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const checklist = await getOrCreateDailyChecklistSupabase(userId, checklistDate);
      if (!checklist) return {};

      const { data: entries, error } = await supabase
        .from("checklist_entries")
        .select("id, completed")
        .eq("checklist_id", checklist.id);

      if (error || !entries) {
        if (error) console.error("loadDailyEntries Supabase error:", error.message);
        return {};
      }

      const prefix = `${checklist.id}:`;
      return Object.fromEntries(
        entries.map((e) => {
          const entryId = String(e.id);
          return [
            entryId.startsWith(prefix) ? entryId.slice(prefix.length) : entryId,
            Boolean(e.completed),
          ];
        }),
      );
    }

    const db = getDb();
    if (!db) return {};

    const checklist = await getOrCreateDailyChecklist(userId, checklistDate);
    if (!checklist) return {};

    const entries = await db
      .select()
      .from(checklistEntries)
      .where(eq(checklistEntries.checklistId, checklist.id));

    const prefix = `${checklist.id}:`;
    return Object.fromEntries(
      entries.map((e) => [
        e.id.startsWith(prefix) ? e.id.slice(prefix.length) : e.id,
        e.completed,
      ]),
    );
  } catch (error) {
    console.error("loadDailyEntries error:", error);
    return {};
  }
}

// Load checklist entries for multiple dates (for weekly reports / schedule)
export async function loadWeeklyEntries(
  userId: string,
  dates: string[],
): Promise<Record<string, Record<string, boolean>>> {
  try {
    if (dates.length === 0) return {};

    const result: Record<string, Record<string, boolean>> = {};
    for (const d of dates) {
      result[d] = {};
    }

    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data: checklists, error: clErr } = await supabase
        .from("daily_checklists")
        .select("id, checklist_date")
        .eq("user_id", userId)
        .in("checklist_date", dates);

      if (clErr || !checklists || checklists.length === 0) {
        if (clErr) console.error("loadWeeklyEntries Supabase checklists error:", clErr.message);
        return result;
      }

      const checklistIds = checklists.map((c) => String(c.id));
      const { data: entries, error: entErr } = await supabase
        .from("checklist_entries")
        .select("id, checklist_id, label, completed")
        .in("checklist_id", checklistIds);

      if (entErr || !entries) {
        if (entErr) console.error("loadWeeklyEntries Supabase entries error:", entErr.message);
        return result;
      }

      const checklistMap = new Map(
        checklists.map((c) => [String(c.id), String(c.checklist_date)]),
      );

      for (const entry of entries) {
        const checklistId = String(entry.checklist_id);
        const date = checklistMap.get(checklistId);
        if (date && result[date]) {
          const entryId = String(entry.id);
          const prefix = `${checklistId}:`;
          const rawId = entryId.startsWith(prefix)
            ? entryId.slice(prefix.length)
            : entryId;
          result[date][rawId] = Boolean(entry.completed);
          if (entry.label) {
            result[date][String(entry.label)] = Boolean(entry.completed);
          }
        }
      }

      return result;
    }

    const db = getDb();
    if (!db) return result;

    const checklists = await db
      .select()
      .from(dailyChecklists)
      .where(
        and(
          eq(dailyChecklists.userId, userId),
          inArray(dailyChecklists.checklistDate, dates),
        ),
      );

    if (checklists.length === 0) return result;

    const checklistIds = checklists.map((c) => c.id);
    const entries = await db
      .select()
      .from(checklistEntries)
      .where(inArray(checklistEntries.checklistId, checklistIds));

    const checklistMap = new Map(checklists.map((c) => [c.id, c.checklistDate]));

    for (const entry of entries) {
      const date = checklistMap.get(entry.checklistId);
      if (date && result[date]) {
        const prefix = `${entry.checklistId}:`;
        const rawId = entry.id.startsWith(prefix)
          ? entry.id.slice(prefix.length)
          : entry.id;
        result[date][rawId] = entry.completed;
        result[date][entry.label] = entry.completed;
      }
    }

    return result;
  } catch (error) {
    console.error("loadWeeklyEntries error:", error);
    return {};
  }
}

// Load both today's entries and the full Mon–Sun WIB week entries for recurrence resolution
export async function loadCheckinStateForDate(
  userId: string,
  dateIso: string,
): Promise<{
  dailyEntries: Record<string, boolean>;
  weeklyEntriesByDate: Record<string, Record<string, boolean>>;
}> {
  const weekDates = getJakartaWeekDatesMondayToSunday(dateIso);
  const datesToFetch = weekDates.includes(dateIso)
    ? weekDates
    : [...weekDates, dateIso];
  const weeklyEntriesByDate = await loadWeeklyEntries(userId, datesToFetch);
  const dailyEntries = weeklyEntriesByDate[dateIso] ?? {};
  return { dailyEntries, weeklyEntriesByDate };
}

// Toggle or upsert a single checklist entry
export async function upsertChecklistEntry(
  userId: string,
  checklistDate: string,
  entryId: string,
  label: string,
  category: string,
  description: string,
  window: string,
  position: number,
  completed: boolean,
): Promise<boolean> {
  try {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const checklist = await getOrCreateDailyChecklistSupabase(userId, checklistDate);
      if (!checklist) return completed;

      const rowId = `${checklist.id}:${entryId}`;
      const now = new Date().toISOString();

      const { data: existing } = await supabase
        .from("checklist_entries")
        .select("id")
        .eq("checklist_id", checklist.id)
        .in("id", [rowId, entryId])
        .limit(1);

      if (existing && existing.length > 0) {
        const { error: updErr } = await supabase
          .from("checklist_entries")
          .update({
            label: label || undefined,
            category: category || undefined,
            completed,
            completed_at: completed ? now : null,
          })
          .eq("id", existing[0].id)
          .eq("checklist_id", checklist.id);

        if (updErr) {
          console.error("upsertChecklistEntry Supabase update error:", updErr.message);
        }
      } else {
        const { error: insErr } = await supabase.from("checklist_entries").insert({
          id: rowId,
          checklist_id: checklist.id,
          template_item_id: null,
          label,
          category,
          description,
          window,
          position,
          completed,
          completed_at: completed ? now : null,
        });

        if (insErr) {
          console.error("upsertChecklistEntry Supabase insert error:", insErr.message);
        }
      }

      const { data: allEntries } = await supabase
        .from("checklist_entries")
        .select("completed")
        .eq("checklist_id", checklist.id);

      const total = allEntries?.length ?? 0;
      const completedCount = (allEntries ?? []).filter((e) => Boolean(e.completed)).length;
      const progress = total > 0 ? Math.round((completedCount / total) * 100) : 0;

      await supabase
        .from("daily_checklists")
        .update({ progress, updated_at: now })
        .eq("id", checklist.id);

      return completed;
    }

    const db = getDb();
    if (!db) return completed;

    const checklist = await getOrCreateDailyChecklist(userId, checklistDate);
    if (!checklist) return completed;

    const rowId = `${checklist.id}:${entryId}`;

    const existing = await db
      .select()
      .from(checklistEntries)
      .where(
        and(
          eq(checklistEntries.checklistId, checklist.id),
          or(eq(checklistEntries.id, rowId), eq(checklistEntries.id, entryId)),
        ),
      )
      .limit(1);

    const now = new Date();

    if (existing.length > 0) {
      await db
        .update(checklistEntries)
        .set({
          completed,
          completedAt: completed ? now : null,
        })
        .where(
          and(
            eq(checklistEntries.id, existing[0].id),
            eq(checklistEntries.checklistId, checklist.id),
          ),
        );
    } else {
      await db.insert(checklistEntries).values({
        id: rowId,
        checklistId: checklist.id,
        templateItemId: null,
        label,
        category,
        description,
        window,
        position,
        completed,
        completedAt: completed ? now : null,
      });
    }

    const allEntries = await db
      .select()
      .from(checklistEntries)
      .where(eq(checklistEntries.checklistId, checklist.id));

    const completedCount = allEntries.filter((e) => e.completed).length;
    const progress =
      allEntries.length > 0 ? Math.round((completedCount / allEntries.length) * 100) : 0;

    await db
      .update(dailyChecklists)
      .set({ progress, updatedAt: now })
      .where(eq(dailyChecklists.id, checklist.id));

    return completed;
  } catch (error) {
    console.error("upsertChecklistEntry error:", error);
    return completed;
  }
}

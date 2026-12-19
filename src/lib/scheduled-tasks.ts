import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { scheduledTasks } from "@/lib/db/schema";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getDefaultOwnerEmail } from "@/lib/app-env";

export type ScheduledTaskRecord = {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  taskDate: string;
  window: string;
  createdAt?: Date;
  updatedAt?: Date;
};

type CreateScheduledTaskInput = {
  title: string;
  description: string;
  category?: string;
  taskDate: string;
  window?: string;
};

const fallbackUserId = getDefaultOwnerEmail();

function normalizeDate(value: string) {
  return value.slice(0, 10);
}

function mapSupabaseTask(row: Record<string, unknown>): ScheduledTaskRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    description: String(row.description ?? ""),
    category: String(row.category ?? "Scheduled"),
    taskDate: String(row.task_date).slice(0, 10),
    window: String(row.window ?? "Scheduled"),
    createdAt: row.created_at ? new Date(String(row.created_at)) : undefined,
    updatedAt: row.updated_at ? new Date(String(row.updated_at)) : undefined,
  };
}

export async function getScheduledTasksByDate(
  taskDate: string,
  userId = fallbackUserId,
): Promise<ScheduledTaskRecord[]> {
  const dateValue = normalizeDate(taskDate);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("scheduled_tasks")
      .select("*")
      .eq("user_id", userId)
      .eq("task_date", dateValue)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("getScheduledTasksByDate Supabase error:", error.message);
      return [];
    }

    return (data ?? [])
      .filter((row) => !String(row.id).startsWith("kuliah-sched:"))
      .map((row) => mapSupabaseTask(row as Record<string, unknown>));
  }

  const db = getDb();
  if (!db) {
    return [];
  }

  try {
    const rows = await db
      .select()
      .from(scheduledTasks)
      .where(
        and(
          eq(scheduledTasks.userId, userId),
          eq(scheduledTasks.taskDate, dateValue),
        ),
      )
      .orderBy(asc(scheduledTasks.createdAt));

    return rows.filter((row) => !row.id.startsWith("kuliah-sched:"));
  } catch (error) {
    console.error("Failed to get scheduled tasks by date:", error);
    return [];
  }
}

export async function getScheduledTasksForRange(
  startDate: string,
  endDate: string,
  userId = fallbackUserId,
): Promise<ScheduledTaskRecord[]> {
  const start = normalizeDate(startDate);
  const end = normalizeDate(endDate);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("scheduled_tasks")
      .select("*")
      .eq("user_id", userId)
      .gte("task_date", start)
      .lte("task_date", end)
      .order("task_date", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      console.error("getScheduledTasksForRange Supabase error:", error.message);
      return [];
    }

    return (data ?? [])
      .filter((row) => !String(row.id).startsWith("kuliah-sched:"))
      .map((row) => mapSupabaseTask(row as Record<string, unknown>));
  }

  const db = getDb();
  if (!db) {
    return [];
  }

  try {
    const rows = await db
      .select()
      .from(scheduledTasks)
      .where(and(eq(scheduledTasks.userId, userId)))
      .orderBy(desc(scheduledTasks.taskDate), desc(scheduledTasks.createdAt));

    return rows.filter(
      (row) =>
        !row.id.startsWith("kuliah-sched:") &&
        row.taskDate >= start &&
        row.taskDate <= end,
    );
  } catch (error) {
    console.error("Failed to get scheduled tasks for range:", error);
    return [];
  }
}

export async function createScheduledTask(
  input: CreateScheduledTaskInput,
  userId = fallbackUserId,
): Promise<ScheduledTaskRecord[]> {
  const now = new Date();
  const id = `scheduled-${crypto.randomUUID()}`;
  const taskDate = normalizeDate(input.taskDate);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("scheduled_tasks").insert({
      id,
      user_id: userId,
      title: input.title.trim(),
      description: input.description.trim() || "Scheduled checklist task",
      category: input.category?.trim() || "Scheduled",
      task_date: taskDate,
      window: input.window?.trim() || "Scheduled",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    });

    if (error) {
      console.error("createScheduledTask Supabase error:", error.message);
      throw new Error("Failed to save scheduled task to Supabase.");
    }

    return getScheduledTasksByDate(taskDate, userId);
  }

  const db = getDb();
  if (!db) {
    return [];
  }

  await db.insert(scheduledTasks).values({
    id,
    userId,
    title: input.title.trim(),
    description: input.description.trim() || "Scheduled checklist task",
    category: input.category?.trim() || "Scheduled",
    taskDate,
    window: input.window?.trim() || "Scheduled",
    createdAt: now,
    updatedAt: now,
  });

  return getScheduledTasksByDate(taskDate, userId);
}

export async function deleteScheduledTask(taskId: string, userId = fallbackUserId) {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase
      .from("scheduled_tasks")
      .delete()
      .eq("id", taskId)
      .eq("user_id", userId);

    if (error) {
      console.error("deleteScheduledTask Supabase error:", error.message);
    }
    return;
  }

  const db = getDb();
  if (!db) {
    return;
  }

  await db
    .delete(scheduledTasks)
    .where(and(eq(scheduledTasks.id, taskId), eq(scheduledTasks.userId, userId)));
}

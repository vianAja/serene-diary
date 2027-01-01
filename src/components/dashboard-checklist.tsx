"use client";

import { startTransition, useCallback, useEffect, useState } from "react";
import { CalendarClock, CheckCheck, Loader2, Sparkles } from "lucide-react";
import {
  getCheckinStorageDateForItem,
  getRecurrenceBadgeLabel,
  resolveCheckinItemsForDate,
  type CheckinRecurrence,
} from "@/lib/checkin-rules";
import type { ChecklistTask, TemplateDefinition } from "@/lib/mock-data";
import {
  loadStoredTemplates,
  mergeActiveTemplateTasks,
} from "@/lib/template-storage";

function getLocalChecklist(storageKey: string): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setLocalChecklist(storageKey: string, state: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

function getStorageKeyForTask(recurrence: CheckinRecurrence, checklistDate: string): string {
  const effectiveDate = getCheckinStorageDateForItem(recurrence, checklistDate);
  return recurrence === "weekly_monday_reset"
    ? `serene_checklist_week_${effectiveDate}`
    : `serene_checklist_${effectiveDate}`;
}

export function DashboardChecklist({
  initialTasks,
  initialTemplates,
  scheduledTasks = [],
  persistedEntries = {},
  weeklyEntriesByDate = {},
  checklistDate,
  isAuthenticated,
}: {
  initialTasks: ChecklistTask[];
  initialTemplates: TemplateDefinition[];
  scheduledTasks?: ChecklistTask[];
  persistedEntries?: Record<string, boolean>;
  weeklyEntriesByDate?: Record<string, Record<string, boolean>>;
  checklistDate: string;
  isAuthenticated: boolean;
}) {
  const [tasks, setTasks] = useState<ChecklistTask[]>(() => {
    const mergedTasks = mergeActiveTemplateTasks(initialTemplates);
    const base = mergedTasks.length > 0 ? mergedTasks : initialTasks;
    const all = [
      ...base,
      ...scheduledTasks.filter((s) => !base.some((b) => b.id === s.id)),
    ];

    return resolveCheckinItemsForDate(
      all,
      checklistDate,
      persistedEntries,
      weeklyEntriesByDate,
    );
  });

  // Track which task IDs are currently being saved to show a spinner
  const [saving, setSaving] = useState<Set<string>>(new Set());

  // Reconcile client-side storage asynchronously to keep SSR hydration deterministic
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const storedTemplates = loadStoredTemplates(initialTemplates);
      const mergedTasks = mergeActiveTemplateTasks(storedTemplates);
      const base = mergedTasks.length > 0 ? mergedTasks : initialTasks;
      const all = [
        ...base,
        ...scheduledTasks.filter((s) => !base.some((b) => b.id === s.id)),
      ];

      const resolved = resolveCheckinItemsForDate(
        all,
        checklistDate,
        persistedEntries,
        weeklyEntriesByDate,
      );

      const dailyLocal = getLocalChecklist(getStorageKeyForTask("daily", checklistDate));
      const weeklyLocal = getLocalChecklist(
        getStorageKeyForTask("weekly_monday_reset", checklistDate),
      );

      setTasks(
        resolved.map((task) => {
          const rec = task.recurrence ?? "daily";
          const effectiveDate = getCheckinStorageDateForItem(rec, checklistDate);
          const hasServerValue =
            rec === "weekly_monday_reset"
              ? Boolean(
                  weeklyEntriesByDate[effectiveDate] &&
                    task.id in weeklyEntriesByDate[effectiveDate],
                )
              : task.id in persistedEntries;

          if (hasServerValue) {
            return task;
          }

          const localBucket =
            rec === "weekly_monday_reset" ? weeklyLocal : dailyLocal;
          if (task.id in localBucket) {
            return { ...task, completed: localBucket[task.id] };
          }
          return task;
        }),
      );
    });

    return () => window.cancelAnimationFrame(frame);
  }, [
    initialTemplates,
    initialTasks,
    scheduledTasks,
    checklistDate,
    persistedEntries,
    weeklyEntriesByDate,
  ]);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((task) => task.completed).length;
  const progress =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const toggleTask = useCallback(
    (taskId: string) => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;

      const nextCompleted = !task.completed;
      const recurrence: CheckinRecurrence = task.recurrence ?? "daily";

      // 1. Optimistic UI update
      startTransition(() => {
        setTasks((current) =>
          current.map((t) =>
            t.id === taskId ? { ...t, completed: nextCompleted } : t,
          ),
        );
      });

      // 2. Immediate localStorage persistence (respecting Mon-Sun weekly key for weekly_monday_reset)
      const storageKey = getStorageKeyForTask(recurrence, checklistDate);
      const currentLocal = getLocalChecklist(storageKey);
      currentLocal[taskId] = nextCompleted;
      setLocalChecklist(storageKey, currentLocal);

      if (!isAuthenticated) {
        return;
      }

      // 3. Persist to DB via background API call
      const taskIndex = tasks.findIndex((t) => t.id === taskId);
      setSaving((prev) => new Set(prev).add(taskId));

      fetch(`/api/checklist/${checklistDate}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: taskId,
          label: task.label,
          category: task.category,
          description: task.description,
          window: task.window,
          recurrence,
          position: taskIndex,
          completed: nextCompleted,
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            console.warn("Checklist API sync returned:", res.status);
          }
        })
        .catch((err) => {
          console.warn(
            "Could not sync checklist to database (persisted locally):",
            err,
          );
        })
        .finally(() => {
          setSaving((prev) => {
            const next = new Set(prev);
            next.delete(taskId);
            return next;
          });
        });
    },
    [tasks, checklistDate, isAuthenticated],
  );

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted">
            Check-in Harian &amp; Mingguan (WIB)
          </p>
          <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.02em] text-foreground md:text-2xl md:text-primary">
            Daily Checklist
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-full bg-secondary/70 px-4 py-2 text-sm font-semibold text-primary">
            {completedTasks}/{totalTasks} selesai
          </div>
          <div className="w-24 overflow-hidden rounded-full bg-secondary/60">
            <div
              className="h-3 rounded-full bg-gradient-to-r from-primary-soft to-primary transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {tasks.map((task, index) => {
          const isSaving = saving.has(task.id);
          const recurrence: CheckinRecurrence = task.recurrence ?? "daily";
          const isWeekly = recurrence === "weekly_monday_reset";
          const isFridayOnly = recurrence === "friday_only";

          return (
            <article
              key={task.id}
              className={`rounded-[18px] border bg-surface p-4 shadow-[0_4px_16px_rgba(17,45,78,0.05)] transition-transform hover:-translate-y-0.5 md:rounded-[24px] md:bg-surface-soft/70 md:shadow-none ${
                isWeekly
                  ? "border-amber-300/80"
                  : isFridayOnly
                    ? "border-teal-300/80"
                    : "border-outline/70"
              } ${task.completed ? "opacity-75" : ""}`}
              style={{ animationDelay: `${index * 80}ms` }}
            >
              <div className="flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => toggleTask(task.id)}
                  aria-pressed={task.completed}
                  aria-label={`Mark ${task.label}`}
                  disabled={isSaving}
                  className={`mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors ${
                    task.completed
                      ? "border-primary bg-primary text-white"
                      : "border-outline bg-white text-muted"
                  } ${isSaving ? "cursor-wait opacity-60" : ""}`}
                >
                  {isSaving ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <CheckCheck className="h-5 w-5" />
                  )}
                </button>
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      className={`text-base font-semibold ${
                        task.completed
                          ? "text-muted line-through"
                          : "text-foreground"
                      }`}
                    >
                      {task.label}
                    </h3>
                    {isWeekly && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        <CalendarClock className="h-3 w-3" />
                        {getRecurrenceBadgeLabel(recurrence)}
                      </span>
                    )}
                    {isFridayOnly && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                        <Sparkles className="h-3 w-3" />
                        {getRecurrenceBadgeLabel(recurrence)}
                      </span>
                    )}
                    <span
                      className="rounded-full px-3 py-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] md:hidden"
                      style={{
                        backgroundColor: `${task.color}22`,
                        color: task.color,
                      }}
                    >
                      {task.category}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted">
                    {task.description}
                  </p>
                </div>
                <div className="hidden shrink-0 rounded-full bg-white px-3 py-2 text-xs font-semibold text-muted md:block">
                  {task.window}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

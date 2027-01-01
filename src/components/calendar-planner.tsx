"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { sanitizeMarkdownUrl } from "@/lib/markdown-security";
import {
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GraduationCap,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type {
  CourseItemKind,
  PersistedKuliahSnapshot,
} from "@/lib/kuliah-types";
import {
  extractKuliahScheduleEvents,
  type KuliahScheduleEvent,
} from "@/lib/kuliah-view";

export type ScheduledTask = {
  id: string;
  title: string;
  description: string;
  category: string;
  taskDate: string;
  window: string;
};

const weekLabels = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function formatIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthLabel(date: Date) {
  return date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

function getMonthGrid(monthDate: Date, todayIso: string) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const startDate = new Date(year, month, 1 - startOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + index);
    const iso = formatIsoDate(date);
    return {
      iso,
      day: date.getDate(),
      isCurrentMonth: date.getMonth() === month,
      isToday: iso === todayIso,
    };
  });
}

function kindBadgeClasses(kind: CourseItemKind): string {
  switch (kind) {
    case "uts":
      return "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800";
    case "uas":
      return "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800";
    case "assignment":
      return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800";
    default:
      return "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800";
  }
}

export function CalendarPlanner({
  initialDate,
  initialTasks,
  initialCompletedByDate = {},
  initialKuliahSnapshot,
}: {
  initialDate: string;
  initialTasks: ScheduledTask[];
  initialCompletedByDate?: Record<string, Record<string, boolean>>;
  initialKuliahSnapshot: PersistedKuliahSnapshot;
}) {
  const parsedInitialDate = new Date(`${initialDate}T00:00:00`);
  const [viewMonth, setViewMonth] = useState(
    new Date(parsedInitialDate.getFullYear(), parsedInitialDate.getMonth(), 1),
  );
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [tasksByDate, setTasksByDate] = useState<Record<string, ScheduledTask[]>>({
    [initialDate]: initialTasks,
  });
  const [completedByDate, setCompletedByDate] = useState<
    Record<string, Record<string, boolean>>
  >(initialCompletedByDate);
  const [kuliahSnapshot, setKuliahSnapshot] = useState<PersistedKuliahSnapshot>(
    initialKuliahSnapshot,
  );
  const [savingKeys, setSavingKeys] = useState<Set<string>>(new Set());
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [draft, setDraft] = useState({
    title: "",
    description: "",
    category: "Scheduled",
    window: "Scheduled",
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const grid = useMemo(
    () => getMonthGrid(viewMonth, initialDate),
    [viewMonth, initialDate],
  );
  const monthStart = grid[0]?.iso ?? initialDate;
  const monthEnd = grid[grid.length - 1]?.iso ?? initialDate;

  const kuliahEvents = useMemo(
    () => extractKuliahScheduleEvents(kuliahSnapshot),
    [kuliahSnapshot],
  );

  const kuliahEventsByDate = useMemo(() => {
    const map: Record<string, KuliahScheduleEvent[]> = {};
    for (const ev of kuliahEvents) {
      map[ev.eventDate] = [...(map[ev.eventDate] ?? []), ev];
    }
    return map;
  }, [kuliahEvents]);

  const activeKuliahDeadlines = useMemo(
    () =>
      kuliahEvents.filter(
        (ev) => ev.isActiveDeadline || ev.eventDate >= initialDate,
      ),
    [kuliahEvents, initialDate],
  );

  const selectedTasks = tasksByDate[selectedDate] ?? [];
  const selectedKuliahEvents = kuliahEventsByDate[selectedDate] ?? [];

  useEffect(() => {
    startTransition(async () => {
      try {
        const response = await fetch(
          `/api/scheduled-tasks?startDate=${monthStart}&endDate=${monthEnd}`,
        );
        if (!response.ok) return;
        const payload = (await response.json()) as { tasks?: ScheduledTask[] };
        const grouped: Record<string, ScheduledTask[]> = {};

        for (const task of payload.tasks ?? []) {
          grouped[task.taskDate] = [...(grouped[task.taskDate] ?? []), task];
        }

        setTasksByDate(grouped);
      } catch (err) {
        console.error("Failed loading scheduled tasks:", err);
      }
    });
  }, [monthEnd, monthStart]);

  async function toggleKuliahEvent(ev: KuliahScheduleEvent) {
    const key = `kuliah:${ev.itemId}`;
    const nextManualDone = !ev.manualDone;
    setError(null);

    setKuliahSnapshot((prev) => ({
      ...prev,
      courses: prev.courses.map((course) => ({
        ...course,
        items: course.items.map((item) =>
          item.id === ev.itemId
            ? {
                ...item,
                manualDone: nextManualDone,
                isCompleted: nextManualDone || item.edlinkDone,
              }
            : item,
        ),
      })),
    }));

    setSavingKeys((prev) => new Set(prev).add(key));
    try {
      const res = await fetch("/api/kuliah/items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: ev.itemId, manualDone: nextManualDone }),
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        error?: string;
        item?: {
          itemId: string;
          edlinkDone: boolean;
          manualDone: boolean;
          isCompleted: boolean;
        };
      };

      if (!res.ok || !payload.ok || !payload.item) {
        throw new Error(payload.error || "Gagal menyimpan status jadwal kuliah.");
      }

      const confirmed = payload.item;
      setKuliahSnapshot((prev) => ({
        ...prev,
        courses: prev.courses.map((course) => ({
          ...course,
          items: course.items.map((item) =>
            item.id === ev.itemId
              ? {
                  ...item,
                  edlinkDone: confirmed.edlinkDone,
                  manualDone: confirmed.manualDone,
                  isCompleted: confirmed.isCompleted,
                }
              : item,
          ),
        })),
      }));
    } catch (err) {
      setKuliahSnapshot((prev) => ({
        ...prev,
        courses: prev.courses.map((course) => ({
          ...course,
          items: course.items.map((item) =>
            item.id === ev.itemId
              ? {
                  ...item,
                  manualDone: ev.manualDone,
                  isCompleted: ev.manualDone || item.edlinkDone,
                }
              : item,
          ),
        })),
      }));
      setError(
        err instanceof Error ? err.message : "Gagal memperbarui status kuliah.",
      );
    } finally {
      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }

  async function toggleCustomTask(task: ScheduledTask) {
    const key = `task:${task.id}`;
    const current = Boolean(completedByDate[task.taskDate]?.[task.id]);
    const next = !current;
    setError(null);

    setCompletedByDate((prev) => ({
      ...prev,
      [task.taskDate]: {
        ...(prev[task.taskDate] ?? {}),
        [task.id]: next,
      },
    }));

    setSavingKeys((prev) => new Set(prev).add(key));
    try {
      const res = await fetch(`/api/checklist/${task.taskDate}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: task.id,
          label: task.title,
          category: task.category,
          description: task.description,
          window: task.window,
          position: 0,
          completed: next,
        }),
      });
      if (!res.ok) {
        throw new Error("Gagal menyimpan status tugas terjadwal.");
      }
    } catch (err) {
      setCompletedByDate((prev) => ({
        ...prev,
        [task.taskDate]: {
          ...(prev[task.taskDate] ?? {}),
          [task.id]: current,
        },
      }));
      setError(
        err instanceof Error ? err.message : "Gagal menyimpan checklist.",
      );
    } finally {
      setSavingKeys((prev) => {
        const nextSet = new Set(prev);
        nextSet.delete(key);
        return nextSet;
      });
    }
  }

  function addTask() {
    if (!draft.title.trim()) {
      setError("Judul jadwal wajib diisi.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const response = await fetch("/api/scheduled-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          taskDate: selectedDate,
        }),
      });
      const payload = (await response.json()) as {
        tasks?: ScheduledTask[];
        error?: string;
      };
      if (!response.ok) {
        setError(payload.error ?? "Gagal menambah jadwal.");
        return;
      }
      setTasksByDate((current) => ({
        ...current,
        [selectedDate]: payload.tasks ?? [],
      }));
      setDraft({
        title: "",
        description: "",
        category: "Scheduled",
        window: "Scheduled",
      });
      setIsComposerOpen(false);
    });
  }

  function removeTask(taskId: string) {
    startTransition(async () => {
      const response = await fetch(`/api/scheduled-tasks?id=${taskId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setError("Tidak dapat menghapus jadwal.");
        return;
      }
      setTasksByDate((current) => ({
        ...current,
        [selectedDate]: (current[selectedDate] ?? []).filter(
          (task) => task.id !== taskId,
        ),
      }));
    });
  }

  const pendingKuliahCount = activeKuliahDeadlines.filter(
    (e) => !e.isCompleted,
  ).length;

  return (
    <div className="space-y-6">
      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        {/* Calendar Grid */}
        <section className="overflow-hidden rounded-[24px] border border-outline/70 bg-white shadow-[0_4px_12px_rgba(137,168,178,0.08)]">
          <div className="flex items-center justify-between border-b border-outline/50 bg-surface-soft px-5 py-4">
            <button
              type="button"
              onClick={() =>
                setViewMonth(
                  (current) =>
                    new Date(current.getFullYear(), current.getMonth() - 1, 1),
                )
              }
              aria-label="Bulan sebelumnya"
              className="rounded-full border border-outline/70 bg-white p-1.5 text-muted transition-colors hover:text-primary"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <p className="text-xl font-semibold text-primary">
              {monthLabel(viewMonth)}
            </p>
            <button
              type="button"
              onClick={() =>
                setViewMonth(
                  (current) =>
                    new Date(current.getFullYear(), current.getMonth() + 1, 1),
                )
              }
              aria-label="Bulan berikutnya"
              className="rounded-full border border-outline/70 bg-white p-1.5 text-muted transition-colors hover:text-primary"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 border-b border-outline/40 bg-surface-soft/50">
            {weekLabels.map((label) => (
              <div
                key={label}
                className="border-r border-outline/20 px-2 py-2 text-center text-xs font-semibold uppercase tracking-[0.16em] text-muted last:border-r-0"
              >
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {grid.map((day) => {
              const customCount = tasksByDate[day.iso]?.length ?? 0;
              const dayKuliah = kuliahEventsByDate[day.iso] ?? [];
              const pendingKuliah = dayKuliah.filter((e) => !e.isCompleted).length;
              const isSelected = day.iso === selectedDate;

              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelectedDate(day.iso)}
                  className={`relative min-h-[104px] border-r border-t border-outline/20 px-2 py-2 text-left transition-colors ${
                    day.isCurrentMonth ? "bg-surface" : "bg-surface-soft/70"
                  } ${
                    isSelected
                      ? "ring-2 ring-inset ring-primary/60 bg-secondary/35"
                      : "hover:bg-surface-soft"
                  }`}
                >
                  <span
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                      day.isToday
                        ? "bg-primary text-white"
                        : day.isCurrentMonth
                          ? "text-foreground"
                          : "text-muted"
                    }`}
                  >
                    {day.day}
                  </span>

                  <div className="mt-1.5 space-y-1">
                    {dayKuliah.length > 0 ? (
                      <div
                        className={`truncate rounded-[7px] px-1.5 py-0.5 text-[10px] font-bold ${
                          pendingKuliah > 0
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200"
                            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200"
                        }`}
                      >
                        {dayKuliah.length} Kuliah
                        {pendingKuliah > 0 ? ` (${pendingKuliah} belum)` : " ✓"}
                      </div>
                    ) : null}

                    {customCount > 0 ? (
                      <div className="truncate rounded-[7px] bg-secondary/70 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        {customCount} jadwal
                      </div>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Daily Agenda Panel */}
        <aside className="rounded-[24px] border border-outline/70 bg-white p-5 shadow-[0_4px_12px_rgba(137,168,178,0.08)]">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
              Agenda Tanggal Terpilih
            </p>
            <button
              type="button"
              onClick={() => setIsComposerOpen((current) => !current)}
              aria-label="Tambah jadwal"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-outline/70 bg-white text-primary transition-all hover:-translate-y-0.5 hover:bg-surface-soft"
            >
              {isComposerOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </button>
          </div>
          <h3 className="mt-2 text-2xl font-semibold text-primary">
            {selectedDate}
          </h3>
          <p className="mt-1 text-xs text-muted">
            Tenggat Kuliah (Tugas/UTS/UAS) dan jadwal pribadi dapat langsung dicentang di sini.
          </p>

          {isComposerOpen ? (
            <div className="mt-4 rounded-[14px] border border-outline/70 bg-surface-soft p-3">
              <div className="grid gap-2">
                <input
                  value={draft.title}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                  placeholder="Judul jadwal / pengingat"
                  className="rounded-[10px] border border-outline bg-white px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <textarea
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Catatan tambahan"
                  className="min-h-16 rounded-[10px] border border-outline bg-white px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={draft.category}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        category: event.target.value,
                      }))
                    }
                    placeholder="Kategori"
                    className="rounded-[10px] border border-outline bg-white px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                  <input
                    value={draft.window}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        window: event.target.value,
                      }))
                    }
                    placeholder="Jam / Waktu"
                    className="rounded-[10px] border border-outline bg-white px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
                <button
                  type="button"
                  onClick={addTask}
                  disabled={isPending}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-wait disabled:opacity-70"
                >
                  <Plus className="h-4 w-4" />
                  Simpan Jadwal
                </button>
              </div>
            </div>
          ) : null}

          <div className="mt-4 space-y-2.5">
            {selectedKuliahEvents.map((ev) => {
              const saving = savingKeys.has(`kuliah:${ev.itemId}`);
              return (
                <article
                  key={ev.id}
                  className={`rounded-[14px] border border-outline/70 bg-surface-soft p-3 ${
                    ev.isCompleted ? "opacity-75" : ""
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleKuliahEvent(ev)}
                      disabled={saving}
                      aria-pressed={ev.isCompleted}
                      aria-label={`Centang ${ev.courseName} - ${ev.title}`}
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        ev.isCompleted
                          ? "border-primary bg-primary text-white"
                          : "border-outline bg-white text-transparent hover:border-primary"
                      }`}
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${kindBadgeClasses(
                            ev.kind,
                          )}`}
                        >
                          {ev.kindLabel}
                        </span>
                        <span className="text-[11px] font-medium text-muted">
                          Sesi {ev.session}
                        </span>
                      </div>
                      <p
                        className={`mt-1 text-sm font-semibold ${
                          ev.isCompleted
                            ? "text-muted line-through"
                            : "text-foreground"
                        }`}
                      >
                        {ev.courseName} — {ev.title}
                      </p>
                      <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-300">
                        {ev.deadline}
                      </p>
                    </div>

                    {sanitizeMarkdownUrl(ev.url, "image") ? (
                      <a
                        href={sanitizeMarkdownUrl(ev.url, "image")!}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Buka ${ev.title} di Edlink`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline bg-white text-muted hover:text-primary"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : null}
                  </div>
                </article>
              );
            })}

            {selectedTasks.map((task) => {
              const checked = Boolean(completedByDate[task.taskDate]?.[task.id]);
              const saving = savingKeys.has(`task:${task.id}`);
              return (
                <article
                  key={task.id}
                  className={`rounded-[14px] border border-outline/60 bg-surface-soft px-3 py-3 ${
                    checked ? "opacity-75" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleCustomTask(task)}
                        disabled={saving}
                        aria-pressed={checked}
                        aria-label={`Centang ${task.title}`}
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          checked
                            ? "border-primary bg-primary text-white"
                            : "border-outline bg-white text-transparent hover:border-primary"
                        }`}
                      >
                        {saving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <div>
                        <p
                          className={`text-sm font-semibold ${
                            checked ? "text-muted line-through" : "text-foreground"
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {task.description}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeTask(task.id)}
                      aria-label={`Hapus ${task.title}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-muted hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}

            {!isPending &&
            selectedTasks.length === 0 &&
            selectedKuliahEvents.length === 0 ? (
              <article className="rounded-[12px] border border-dashed border-outline px-3 py-4 text-center text-sm text-muted">
                Tidak ada tenggat kuliah atau jadwal pada {selectedDate}.
              </article>
            ) : null}
          </div>
        </aside>
      </div>

      {/* ============================================================
          TENGGAT KULIAH AKTIF (TUGAS, UTS & UAS) — CHECKBOX INTERAKTIF
         ============================================================ */}
      <section className="surface-card rounded-[26px] p-5 md:p-6">
        <div className="flex flex-col gap-3 border-b border-outline/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
              <CalendarClock className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-foreground">
                Tenggat Kuliah Aktif — Tugas, UTS &amp; UAS
              </h3>
              <p className="mt-0.5 text-sm text-muted">
                {pendingKuliahCount > 0
                  ? `${pendingKuliahCount} tugas/ujian belum selesai. Centang langsung dari sini agar sinkron dengan Weekly Checklist & Supabase.`
                  : "Semua tugas/ujian aktif saat ini sudah selesai."}
              </p>
            </div>
          </div>

          <Link
            href="/reports/weekly"
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-outline bg-surface-soft px-4 py-2 text-xs font-semibold text-primary hover:bg-secondary/60"
          >
            <span>Buka Weekly Checklist</span>
          </Link>
        </div>

        {activeKuliahDeadlines.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-outline p-4 text-sm text-muted">
            Belum ada tenggat Tugas, UTS, atau UAS aktif. Jalankan sinkronisasi data kuliah dari Weekly Checklist.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {activeKuliahDeadlines.map((ev) => {
              const saving = savingKeys.has(`kuliah:${ev.itemId}`);
              return (
                <article
                  key={ev.id}
                  className={`flex items-start gap-3 rounded-[18px] border border-outline/70 bg-surface-soft/70 p-4 ${
                    ev.isCompleted ? "opacity-75" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleKuliahEvent(ev)}
                    disabled={saving}
                    aria-pressed={ev.isCompleted}
                    aria-label={`Centang ${ev.courseName} ${ev.title}`}
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      ev.isCompleted
                        ? "border-primary bg-primary text-white"
                        : "border-outline bg-white text-transparent hover:border-primary"
                    }`}
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${kindBadgeClasses(
                          ev.kind,
                        )}`}
                      >
                        {ev.kindLabel}
                      </span>
                      <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-muted">
                        Sesi {ev.session}
                      </span>
                      <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-primary">
                        {ev.eventDate}
                      </span>
                      {ev.edlinkDone ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                          Selesai di Edlink
                        </span>
                      ) : ev.manualDone ? (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                          Dicentang Manual
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                          Belum Selesai
                        </span>
                      )}
                    </div>

                    <p
                      className={`mt-1.5 text-sm font-bold ${
                        ev.isCompleted
                          ? "text-muted line-through"
                          : "text-foreground"
                      }`}
                    >
                      {ev.courseName} — {ev.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">{ev.lecturer}</p>
                    <p className="mt-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      Tenggat: {ev.deadline}
                    </p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(ev.eventDate);
                        const d = new Date(`${ev.eventDate}T00:00:00`);
                        setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                      }}
                      className="rounded-lg border border-outline bg-white px-2 py-1 text-[10px] font-semibold text-muted hover:text-primary"
                    >
                      Lihat Tgl
                    </button>
                    {sanitizeMarkdownUrl(ev.url, "image") ? (
                      <a
                        href={sanitizeMarkdownUrl(ev.url, "image")!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-outline bg-white px-2 py-1 text-[10px] font-semibold text-primary hover:bg-surface-soft"
                      >
                        <span>Edlink</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ============================================================
          DAFTAR MATA KULIAH & JADWAL AKTIF
         ============================================================ */}
      {kuliahSnapshot.courses.length > 0 ? (
        <section className="surface-card rounded-[26px] p-5 md:p-6">
          <div className="flex items-center gap-3 border-b border-outline/70 pb-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-foreground">
                Daftar Mata Kuliah Aktif ({kuliahSnapshot.courses.length})
              </h3>
              <p className="text-sm text-muted">
                {kuliahSnapshot.semesterLabel} • {kuliahSnapshot.academicPeriod} • Sesi Aktif{" "}
                {kuliahSnapshot.currentSession}
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kuliahSnapshot.courses.map((course) => {
              const courseEvents = kuliahEvents.filter(
                (e) => e.classId === course.classId && e.isActiveDeadline,
              );
              const pending = courseEvents.filter((e) => !e.isCompleted).length;
              return (
                <article
                  key={course.classId}
                  className="rounded-[18px] border border-outline/70 bg-surface-soft/70 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-bold text-primary">
                      {course.classCode || "MK"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        pending > 0
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                          : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                      }`}
                    >
                      {pending > 0 ? `${pending} tenggat` : "Aman"}
                    </span>
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-foreground">
                    {course.name}
                  </h4>
                  <p className="mt-1 text-xs text-muted">{course.lecturer}</p>
                  {course.schedule?.day || course.schedule?.time ? (
                    <p className="mt-2 text-xs font-semibold text-primary">
                      Jadwal:{" "}
                      {[course.schedule.day, course.schedule.time]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  ) : null}
                  {sanitizeMarkdownUrl(course.url, "image") ? (
                    <a
                      href={sanitizeMarkdownUrl(course.url, "image")!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <span>Buka Kelas Edlink</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { sanitizeMarkdownUrl } from "@/lib/markdown-security";
import {
  BookOpenText,
  CalendarClock,
  Check,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Loader2,
  RefreshCw,
} from "lucide-react";
import type {
  CourseItemKind,
  PersistedKuliahSnapshot,
} from "@/lib/kuliah-types";
import {
  buildKuliahWeeklyView,
  getKindLabel,
  type KuliahWeekSelection,
} from "@/lib/kuliah-view";

export type WeeklyDayColumn = {
  iso: string;
  label: string;
  date: string;
  isToday: boolean;
};

type TahlilWeeklyItem = {
  id: string;
  label: string;
  description: string;
};

const TAHLIL_WEEKLY_ITEMS: TahlilWeeklyItem[] = [
  {
    id: "weekly-tahlil-doa-arwah",
    label: "Tahlil & Doa Arwah Mingguan",
    description:
      "Bacaan Tawasul, Surat & Dzikir Tahlil NU lengkap beserta Doa Arwah untuk keluarga dan ahli kubur.",
  },
];

function kindBadgeClasses(kind: CourseItemKind): string {
  switch (kind) {
    case "uts":
      return "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800";
    case "uas":
      return "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800";
    case "assignment":
      return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800";
    case "vicon":
    case "quiz":
    case "cbt":
      return "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800";
    default:
      return "bg-surface-soft text-muted border-outline";
  }
}

export function WeeklyChecklistBoard({
  days,
  initialTahlilCompletion,
  initialKuliahSnapshot,
}: {
  days: WeeklyDayColumn[];
  initialTahlilCompletion: Record<string, Record<string, boolean>>;
  initialKuliahSnapshot: PersistedKuliahSnapshot;
}) {
  const [tahlilState, setTahlilState] = useState<
    Record<string, Record<string, boolean>>
  >(initialTahlilCompletion);
  const [kuliahSnapshot, setKuliahSnapshot] = useState<PersistedKuliahSnapshot>(
    initialKuliahSnapshot,
  );
  const [selection, setSelection] = useState<KuliahWeekSelection>("current");
  const [savingKeys, setSavingKeys] = useState<Set<string>>(new Set());
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isSyncing, startSync] = useTransition();

  const kuliahView = useMemo(
    () => buildKuliahWeeklyView(kuliahSnapshot, selection),
    [kuliahSnapshot, selection],
  );

  // Weekly Tahlil progress: done if checked on at least one day this week
  const tahlilCheckedDaysCount = useMemo(() => {
    let count = 0;
    for (const day of days) {
      if (tahlilState[day.iso]?.["weekly-tahlil-doa-arwah"]) {
        count += 1;
      }
    }
    return count;
  }, [days, tahlilState]);

  const tahlilDoneThisWeek = tahlilCheckedDaysCount > 0;

  const totalWeeklyUnits = 1 + kuliahView.totalItems;
  const completedWeeklyUnits =
    (tahlilDoneThisWeek ? 1 : 0) + kuliahView.completedItems;
  const weeklyRate =
    totalWeeklyUnits > 0
      ? Math.round((completedWeeklyUnits / totalWeeklyUnits) * 100)
      : 0;

  async function toggleTahlilDay(dateIso: string, item: TahlilWeeklyItem) {
    const key = `tahlil:${dateIso}:${item.id}`;
    const currentVal = Boolean(tahlilState[dateIso]?.[item.id]);
    const nextVal = !currentVal;

    setTahlilState((prev) => ({
      ...prev,
      [dateIso]: {
        ...(prev[dateIso] ?? {}),
        [item.id]: nextVal,
      },
    }));

    setSavingKeys((prev) => new Set(prev).add(key));
    try {
      const res = await fetch(`/api/checklist/${dateIso}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          label: item.label,
          category: "Tahlil",
          description: item.description,
          window: "Mingguan",
          position: 0,
          completed: nextVal,
        }),
      });
      if (!res.ok) {
        throw new Error("Gagal menyimpan checklist Tahlil ke Supabase.");
      }
    } catch (error) {
      // Revert on failure
      setTahlilState((prev) => ({
        ...prev,
        [dateIso]: {
          ...(prev[dateIso] ?? {}),
          [item.id]: currentVal,
        },
      }));
      setSyncError(
        error instanceof Error
          ? error.message
          : "Gagal menyimpan status Tahlil.",
      );
    } finally {
      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }

  async function toggleKuliahItem(itemId: string, currentManualDone: boolean) {
    const key = `kuliah:${itemId}`;
    const nextManualDone = !currentManualDone;
    setSyncError(null);

    // Optimistic update
    setKuliahSnapshot((prev) => ({
      ...prev,
      courses: prev.courses.map((course) => ({
        ...course,
        items: course.items.map((item) =>
          item.id === itemId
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
        body: JSON.stringify({ itemId, manualDone: nextManualDone }),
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
        throw new Error(payload.error || "Gagal menyimpan status item kuliah.");
      }

      const confirmed = payload.item;
      setKuliahSnapshot((prev) => ({
        ...prev,
        courses: prev.courses.map((course) => ({
          ...course,
          items: course.items.map((item) =>
            item.id === itemId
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
    } catch (error) {
      // Rollback on failure
      setKuliahSnapshot((prev) => ({
        ...prev,
        courses: prev.courses.map((course) => ({
          ...course,
          items: course.items.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  manualDone: currentManualDone,
                  isCompleted: currentManualDone || item.edlinkDone,
                }
              : item,
          ),
        })),
      }));
      setSyncError(
        error instanceof Error
          ? error.message
          : "Gagal menyinkronkan checklist kuliah ke Supabase.",
      );
    } finally {
      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }

  function handleRefreshKuliah() {
    setSyncError(null);
    setSyncNotice(null);
    startSync(async () => {
      try {
        const res = await fetch("/api/kuliah", {
          method: "GET",
          cache: "no-store",
        });
        const payload = (await res.json()) as {
          error?: string;
          snapshot?: PersistedKuliahSnapshot;
        };

        if (!res.ok || !payload.snapshot) {
          throw new Error(
            payload.error || "Gagal memuat ulang data kuliah dari Supabase.",
          );
        }

        setKuliahSnapshot(payload.snapshot);
        const totalItemsCount = payload.snapshot.courses.reduce(
          (sum, course) => sum + course.items.length,
          0,
        );
        setSyncNotice(
          `Data kuliah dimuat ulang: ${payload.snapshot.courses.length} mata kuliah dan ${totalItemsCount} item dari Supabase.`,
        );
      } catch (error) {
        setSyncError(
          error instanceof Error
            ? error.message
            : "Gagal memuat ulang data kuliah.",
        );
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="surface-card rounded-[28px] p-6 md:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
              Weekly Checklist • Fokus Mingguan
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-primary">
              Weekly Checklist (Tahlil &amp; Kuliah)
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-7 text-muted">
              Hanya menampilkan dua fokus utama mingguan: <strong>Tahlil</strong> dan{" "}
              <strong>Kuliah</strong> (terintegrasi langsung dengan data Edlink Bot Alya &amp; Supabase).
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 lg:min-w-[380px]">
            <div className="rounded-[20px] border border-outline/70 bg-surface-soft px-4 py-3">
              <p className="text-xs text-muted">Progres Minggu</p>
              <p className="mt-1 text-xl font-bold text-primary">{weeklyRate}%</p>
            </div>
            <div className="rounded-[20px] border border-outline/70 bg-surface-soft px-4 py-3">
              <p className="text-xs text-muted">Tahlil</p>
              <p className="mt-1 text-xl font-bold text-[#0d9488] dark:text-[#2dd4bf]">
                {tahlilDoneThisWeek ? "Selesai" : "Belum"}
              </p>
            </div>
            <div className="rounded-[20px] border border-outline/70 bg-surface-soft px-4 py-3">
              <p className="text-xs text-muted">Kuliah Aktif</p>
              <p className="mt-1 text-xl font-bold text-foreground">
                {kuliahView.completedItems}/{kuliahView.totalItems}
              </p>
            </div>
          </div>
        </div>
      </section>

      {syncError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {syncError}
        </div>
      ) : null}

      {syncNotice ? (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {syncNotice}
        </div>
      ) : null}

      {/* ============================================================
          KATEGORI 1: TAHLIL
         ============================================================ */}
      <section
        aria-labelledby="weekly-tahlil-heading"
        className="surface-card rounded-[28px] p-5 md:p-7"
      >
        <div className="flex flex-col gap-4 border-b border-outline/70 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0d9488]/12 text-[#0d9488] dark:text-[#2dd4bf]">
              <BookOpenText className="h-5 w-5" />
            </span>
            <div>
              <span className="inline-flex rounded-full bg-[#0d9488]/12 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#0d9488] dark:text-[#2dd4bf]">
                Kategori 1 • Tahlil
              </span>
              <h2
                id="weekly-tahlil-heading"
                className="mt-1 text-xl font-bold text-foreground"
              >
                Tahlil &amp; Doa Arwah Mingguan
              </h2>
              <p className="mt-1 text-sm text-muted">
                Centang hari pelaksanaan Tahlil minggu ini (tersimpan otomatis di Supabase).
              </p>
            </div>
          </div>

          <Link
            href="/tahlil"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#0d9488] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            <BookOpenText className="h-4 w-4" />
            <span>Buka Tahlil &amp; Doa Lengkap</span>
          </Link>
        </div>

        <div className="mt-5 overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-[240px_repeat(7,minmax(64px,1fr))] gap-2 px-2 py-2 text-center text-xs font-semibold uppercase tracking-[0.18em] text-muted">
              <div className="text-left">Item Tahlil</div>
              {days.map((day) => (
                <div key={day.iso}>
                  <div className={day.isToday ? "text-primary font-bold" : ""}>
                    {day.label}
                  </div>
                  <div
                    className={`mt-0.5 text-sm font-semibold ${
                      day.isToday ? "text-primary" : "text-foreground"
                    }`}
                  >
                    {day.date}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-2 space-y-2">
              {TAHLIL_WEEKLY_ITEMS.map((item) => (
                <div
                  key={item.id}
                  className="grid grid-cols-[240px_repeat(7,minmax(64px,1fr))] items-center gap-2 rounded-[20px] border border-outline/70 bg-surface-soft/70 px-3 py-3.5"
                >
                  <div className="pr-2">
                    <p className="font-semibold text-foreground">{item.label}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {tahlilCheckedDaysCount > 0
                        ? `Terlaksana ${tahlilCheckedDaysCount}× minggu ini`
                        : "Belum dicentang minggu ini"}
                    </p>
                  </div>
                  {days.map((day) => {
                    const checked = Boolean(tahlilState[day.iso]?.[item.id]);
                    const saving = savingKeys.has(`tahlil:${day.iso}:${item.id}`);
                    return (
                      <div key={day.iso} className="flex justify-center">
                        <button
                          type="button"
                          onClick={() => toggleTahlilDay(day.iso, item)}
                          disabled={saving}
                          aria-pressed={checked}
                          aria-label={`${item.label} pada ${day.iso}`}
                          className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition-all ${
                            checked
                              ? "border-[#0d9488] bg-[#0d9488] text-white shadow-sm"
                              : day.isToday
                                ? "border-primary/50 bg-white text-muted hover:border-[#0d9488]"
                                : "border-outline bg-white text-muted hover:border-[#0d9488]"
                          } ${saving ? "cursor-wait opacity-60" : ""}`}
                        >
                          {saving ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-5 w-5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          KATEGORI 2: KULIAH (INTEGRASI BOT ALYA -> SUPABASE)
         ============================================================ */}
      <section
        aria-labelledby="weekly-kuliah-heading"
        className="surface-card rounded-[28px] p-5 md:p-7"
      >
        <div className="flex flex-col gap-4 border-b border-outline/70 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                  Kategori 2 • Kuliah
                </span>
                {kuliahSnapshot.academicPeriod ? (
                  <span className="rounded-full border border-outline bg-surface-soft px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                    {kuliahSnapshot.semesterLabel} • {kuliahSnapshot.academicPeriod} • Sesi{" "}
                    {kuliahSnapshot.currentSession}
                  </span>
                ) : null}
              </div>
              <h2
                id="weekly-kuliah-heading"
                className="mt-1 text-xl font-bold text-foreground"
              >
                Checklist Mata Kuliah, Tugas, UTS &amp; UAS
              </h2>
              <p className="mt-1 text-sm text-muted">
                Menampilkan sesi aktif (Sesi {kuliahSnapshot.currentSession}) beserta Tugas/UTS/UAS minggu sebelumnya yang deadline-nya belum lewat.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/schedule"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-outline bg-surface px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-soft"
            >
              <CalendarClock className="h-4 w-4 text-primary" />
              <span>Lihat di Schedule</span>
            </Link>
            <button
              type="button"
              onClick={handleRefreshKuliah}
              disabled={isSyncing}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90 disabled:cursor-wait disabled:opacity-70"
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>{isSyncing ? "Memuat ulang..." : "Refresh Data Kuliah"}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelection("current")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selection === "current"
                ? "bg-primary text-white"
                : "border border-outline bg-surface-soft text-muted hover:text-foreground"
            }`}
          >
            Minggu Aktif (Sesi {kuliahSnapshot.currentSession} + Tenggat Aktif)
          </button>
          <button
            type="button"
            onClick={() => setSelection("tasks")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selection === "tasks"
                ? "bg-primary text-white"
                : "border border-outline bg-surface-soft text-muted hover:text-foreground"
            }`}
          >
            Semua Tugas / UTS / UAS
          </button>
          <button
            type="button"
            onClick={() => setSelection("all")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selection === "all"
                ? "bg-primary text-white"
                : "border border-outline bg-surface-soft text-muted hover:text-foreground"
            }`}
          >
            Semua Sesi &amp; Materi
          </button>
        </div>

        {kuliahSnapshot.courses.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-outline bg-surface-soft/70 p-6 text-center">
            <p className="text-base font-semibold text-foreground">
              Belum ada data Kuliah tersinkron di Supabase
            </p>
            <p className="mt-1.5 text-sm text-muted">
              Sinkronkan data kuliah dari Bot Alya ke{" "}
              <code className="rounded bg-surface px-1.5 py-0.5 text-xs">
                POST /api/kuliah/sync
              </code>{" "}
              (atau jalankan{" "}
              <code className="rounded bg-surface px-1.5 py-0.5 text-xs">
                npm run sync:kuliah
              </code>{" "}
              di lingkungan lokal), lalu klik <strong>Refresh Data Kuliah</strong> di atas.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {kuliahView.courses.map(({ course, items, completedCount, totalCount, pendingCount }) => (
              <article
                key={course.classId}
                className="flex flex-col rounded-[22px] border border-outline/80 bg-surface-soft/60 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-bold text-primary">
                        {course.classCode || "MK"}
                      </span>
                      {course.schedule?.day || course.schedule?.time ? (
                        <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                          {[course.schedule.day, course.schedule.time]
                            .filter(Boolean)
                            .join(" • ")}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-foreground">
                      {course.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">{course.lecturer}</p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <span
                      className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        pendingCount === 0
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                      }`}
                    >
                      {totalCount === 0
                        ? "Tidak ada item"
                        : pendingCount === 0
                          ? `Selesai (${completedCount}/${totalCount})`
                          : `${pendingCount} belum`}
                    </span>
                    {sanitizeMarkdownUrl(course.url, "image") ? (
                      <a
                        href={sanitizeMarkdownUrl(course.url, "image")!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                      >
                        <span>Edlink</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3.5 space-y-2">
                  {items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-outline/80 bg-surface px-3 py-2.5 text-xs text-muted">
                      Tidak ada tugas/materi aktif pada filter ini.
                    </p>
                  ) : (
                    items.map((item) => {
                      const saving = savingKeys.has(`kuliah:${item.id}`);
                      return (
                        <div
                          key={item.id}
                          className={`flex items-start gap-3 rounded-xl border border-outline/70 bg-surface p-3 transition-opacity ${
                            item.isCompleted ? "opacity-75" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              toggleKuliahItem(item.id, item.manualDone)
                            }
                            disabled={saving}
                            aria-pressed={item.isCompleted}
                            aria-label={`Tandai ${item.title}`}
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              item.isCompleted
                                ? "border-primary bg-primary text-white"
                                : "border-outline bg-white text-transparent hover:border-primary"
                            } ${saving ? "cursor-wait opacity-60" : ""}`}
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
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${kindBadgeClasses(
                                  item.kind,
                                )}`}
                              >
                                {getKindLabel(item.kind)}
                              </span>
                              <span className="text-[11px] font-medium text-muted">
                                Sesi {item.session}
                              </span>
                              {item.edlinkDone ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                                  Selesai di Edlink
                                </span>
                              ) : item.manualDone ? (
                                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                                  Dicentang Manual
                                </span>
                              ) : null}
                            </div>

                            <p
                              className={`mt-1 text-sm font-semibold leading-snug ${
                                item.isCompleted
                                  ? "text-muted line-through"
                                  : "text-foreground"
                              }`}
                            >
                              {item.title}
                            </p>

                            {item.deadline ? (
                              <p className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                                Tenggat: {item.deadline}
                              </p>
                            ) : null}
                          </div>

                          {sanitizeMarkdownUrl(item.url, "image") ? (
                            <a
                              href={sanitizeMarkdownUrl(item.url, "image")!}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Buka ${item.title} di Edlink`}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline/70 text-muted hover:border-primary hover:text-primary"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

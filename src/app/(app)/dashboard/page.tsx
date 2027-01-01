import Link from "next/link";
import { Clock, Flame, Sparkles } from "lucide-react";
import { DashboardChecklist } from "@/components/dashboard-checklist";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import {
  DAILY_ROUTINE_SCHEDULE,
  resolveCheckinItemsForDate,
} from "@/lib/checkin-rules";
import { loadCheckinStateForDate } from "@/lib/daily-checklist";
import { getJakartaDateString, isFridayInJakarta } from "@/lib/date-utils";
import { getDailyDashboardSnapshot } from "@/lib/mock-data";
import { getScheduledTasksByDate } from "@/lib/scheduled-tasks";
import { getTemplateLibrary } from "@/lib/template-library";
import { mergeActiveTemplateTasks } from "@/lib/template-storage";

export const dynamic = "force-dynamic";

const toneStyles: Record<string, string> = {
  morning: "border-l-teal-600 bg-surface-soft",
  work: "border-l-primary bg-surface-soft",
  break: "border-l-amber-500 bg-surface-soft",
  focus: "border-l-violet-600 bg-surface-soft",
  free: "border-l-emerald-500 bg-surface-soft",
  sleep: "border-l-slate-500 bg-surface-soft",
};

export default async function DashboardPage() {
  const dashboard = getDailyDashboardSnapshot();
  const userId = await getAuthorizedUserId();
  const today = getJakartaDateString();
  const isFridayWib = isFridayInJakarta(today);

  const [templateLibrary, scheduledTasks, checkinState] = await Promise.all([
    getTemplateLibrary(userId ?? undefined),
    userId ? getScheduledTasksByDate(today, userId) : Promise.resolve([]),
    userId
      ? loadCheckinStateForDate(userId, today)
      : Promise.resolve({ dailyEntries: {}, weeklyEntriesByDate: {} }),
  ]);

  const todayScheduledChecklist = scheduledTasks.map((task) => ({
    id: task.id,
    label: task.title,
    category: task.category,
    description: task.description,
    completed: false,
    color: "#47626c",
    window: task.window,
    recurrence: "daily" as const,
  }));

  const mergedTasks = mergeActiveTemplateTasks(templateLibrary);
  const baseTasks = mergedTasks.length > 0 ? mergedTasks : dashboard.checklist;
  const rawChecklist = [...baseTasks, ...todayScheduledChecklist];

  // Resolve WIB recurrence visibility (friday_only) and completion (weekly_monday_reset)
  const resolvedChecklist = resolveCheckinItemsForDate(
    rawChecklist,
    today,
    checkinState.dailyEntries,
    checkinState.weeklyEntriesByDate,
  );

  const completedCount = resolvedChecklist.filter((task) => task.completed).length;
  const totalCount = resolvedChecklist.length;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const progressLabel = `${progressPercent}%`;

  return (
    <div className="space-y-8">
      <section className="space-y-4 md:hidden">
        <div className="space-y-2 pt-1">
          <h1 className="text-[28px] font-bold tracking-[-0.03em] text-foreground">
            {dashboard.heading}
          </h1>
          <p className="text-base italic text-muted">{dashboard.quote}</p>
        </div>

        <article className="surface-card overflow-hidden rounded-[20px] p-5">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">
                Check-in Hari Ini (WIB)
              </p>
              <p className="mt-2 text-2xl font-semibold text-primary">
                {progressLabel} Selesai
              </p>
            </div>
            <p className="text-base font-medium text-muted">
              {completedCount} dari {totalCount}
            </p>
          </div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-surface-strong">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </article>

        <div className="grid grid-cols-2 gap-4">
          <article className="surface-card rounded-[20px] p-4 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">
              Zona Waktu
            </p>
            <div className="mt-3 flex items-center justify-center gap-2">
              <span className="font-semibold text-primary">WIB</span>
              <span className="text-xs text-muted">
                {isFridayWib ? "• Hari Jumat" : "• Asia/Jakarta"}
              </span>
            </div>
          </article>

          <article className="surface-card rounded-[20px] p-4 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">
              Current Streak
            </p>
            <div className="mt-3 flex items-center justify-center gap-2 text-accent">
              <Flame className="h-5 w-5 fill-current" />
              <span className="text-xl font-bold">{dashboard.streakDays} Days</span>
            </div>
          </article>
        </div>
      </section>

      <section className="surface-card fade-up hidden flex-col gap-5 rounded-[30px] p-6 md:flex md:flex-row md:items-end md:justify-between md:p-8">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex w-fit items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.24em] text-primary">
            <Sparkles className="h-4 w-4" />
            Fokus Hari Ini • WIB {isFridayWib ? "• Jumat (Tahlil Aktif)" : ""}
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-[-0.03em] text-foreground md:text-5xl">
              {dashboard.heading}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-7 text-muted md:text-base">
              {dashboard.quote}
            </p>
          </div>
        </div>

        <div className="flex w-full max-w-[540px] items-stretch gap-4">
          <div className="surface-card flex-1 rounded-[26px] p-5">
            <div className="flex items-center justify-between text-sm text-muted">
              <span>Checklist Progress</span>
              <span className="font-semibold text-primary">{progressLabel}</span>
            </div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-secondary/60">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary-soft to-primary"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted">
              {completedCount} dari {totalCount} item aktif hari ini ({today} WIB)
            </p>
          </div>
          <div className="surface-card min-w-[180px] rounded-[24px] p-4">
            <div className="flex items-center gap-2 text-primary">
              <Flame className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-[0.22em]">
                Streak
              </span>
            </div>
            <p className="mt-3 text-3xl font-bold">{dashboard.streakDays}</p>
            <p className="text-sm text-muted">days in a row</p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="surface-card fade-up rounded-[24px] p-4 md:rounded-[30px] md:p-7">
          <DashboardChecklist
            initialTasks={resolvedChecklist}
            initialTemplates={templateLibrary}
            scheduledTasks={todayScheduledChecklist}
            persistedEntries={checkinState.dailyEntries}
            weeklyEntriesByDate={checkinState.weeklyEntriesByDate}
            checklistDate={today}
            isAuthenticated={!!userId}
          />
        </section>

        <aside className="grid gap-6 content-start">
          {/* Flexible Daily Routine Guide */}
          <section className="surface-card fade-up rounded-[30px] p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted">
                  Panduan Fleksibel • WIB
                </p>
                <h3 className="mt-2 flex items-center gap-2 text-xl font-semibold text-primary">
                  <Clock className="h-5 w-5" />
                  Daily Routine
                </h3>
                <p className="mt-1 text-xs leading-5 text-muted">
                  Jam bersifat opsional sebagai ritme panduan, tidak memaksa ketat.
                </p>
              </div>
              <Link
                href="/templates"
                className="shrink-0 rounded-full border border-outline bg-surface px-3 py-1.5 text-xs font-semibold text-primary hover:bg-surface-soft"
              >
                Templates
              </Link>
            </div>

            <ol className="mt-5 space-y-2.5">
              {DAILY_ROUTINE_SCHEDULE.map((block) => (
                <li
                  key={block.id}
                  className={`rounded-2xl border border-outline/60 border-l-4 px-4 py-3 ${
                    toneStyles[block.tone] ?? "border-l-primary bg-surface-soft"
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-primary">
                      {block.timeRange}
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      {block.title}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {block.note}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section className="surface-card fade-up rounded-[30px] p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted">
                  Quick Summary
                </p>
                <h3 className="mt-2 text-xl font-semibold text-primary">
                  This Week
                </h3>
              </div>
              <Link
                href="/reports/weekly"
                className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:-translate-y-0.5"
              >
                Open Report
              </Link>
            </div>
            <div className="mt-5 grid gap-3">
              {dashboard.highlights.map((highlight) => (
                <div
                  key={highlight.label}
                  className="rounded-[22px] border border-outline/70 bg-surface-soft px-4 py-3"
                >
                  <p className="text-sm text-muted">{highlight.label}</p>
                  <p className="mt-1 text-base font-semibold">{highlight.value}</p>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

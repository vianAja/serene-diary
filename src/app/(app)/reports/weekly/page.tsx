import Link from "next/link";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import { loadWeeklyEntries } from "@/lib/daily-checklist";
import { loadKuliahSnapshotFromSupabase } from "@/lib/kuliah-storage";
import {
  WeeklyChecklistBoard,
  type WeeklyDayColumn,
} from "@/components/weekly-checklist-board";

function toWibIsoDate(date: Date) {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getWeekDays(): WeeklyDayColumn[] {
  const now = new Date();
  const todayIso = toWibIsoDate(now);
  const wibMidnight = new Date(`${todayIso}T00:00:00Z`);
  const sunday = new Date(wibMidnight);
  sunday.setUTCDate(wibMidnight.getUTCDate() - wibMidnight.getUTCDay());

  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(sunday);
    day.setUTCDate(sunday.getUTCDate() + index);
    const iso = day.toISOString().slice(0, 10);
    return {
      iso,
      label: day.toLocaleDateString("id-ID", {
        weekday: "short",
        timeZone: "UTC",
      }),
      date: day.toLocaleDateString("id-ID", {
        day: "2-digit",
        timeZone: "UTC",
      }),
      isToday: iso === todayIso,
    };
  });
}

export default async function WeeklyReportPage() {
  const days = getWeekDays();
  const userId = await getAuthorizedUserId();

  // Only load Tahlil weekly completion entries + Kuliah synced snapshot from Supabase.
  // All non-Tahlil & non-Kuliah categories are intentionally excluded from Weekly Checklist.
  const [weeklyEntries, kuliahSnapshot] = await Promise.all([
    userId
      ? loadWeeklyEntries(userId, days.map((d) => d.iso))
      : Promise.resolve<Record<string, Record<string, boolean>>>({}),
    loadKuliahSnapshotFromSupabase(userId ?? undefined),
  ]);

  const tahlilOnlyCompletion: Record<string, Record<string, boolean>> = {};
  for (const day of days) {
    const dayEntries = weeklyEntries[day.iso] ?? {};
    tahlilOnlyCompletion[day.iso] = {
      "weekly-tahlil-doa-arwah": Boolean(
        dayEntries["weekly-tahlil-doa-arwah"] ||
          dayEntries["Tahlil & Doa Arwah Mingguan"],
      ),
    };
  }

  return (
    <div className="space-y-6">
      <nav aria-label="Report period" className="flex gap-2">
        <Link
          href="/reports/weekly"
          aria-current="page"
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-white"
        >
          Weekly Checklist
        </Link>
        <Link
          href="/reports/monthly"
          className="inline-flex min-h-11 items-center rounded-full border border-outline bg-white px-4 text-sm font-semibold text-muted hover:text-primary"
        >
          Monthly
        </Link>
      </nav>

      <WeeklyChecklistBoard
        days={days}
        initialTahlilCompletion={tahlilOnlyCompletion}
        initialKuliahSnapshot={kuliahSnapshot}
      />
    </div>
  );
}

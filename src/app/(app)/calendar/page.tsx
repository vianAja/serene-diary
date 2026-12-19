import { CalendarPlanner } from "@/components/calendar-planner";
import { getAuthorizedUserId } from "@/lib/authorized-user";
import { loadDailyEntries } from "@/lib/daily-checklist";
import { loadKuliahSnapshotFromSupabase } from "@/lib/kuliah-storage";
import { getScheduledTasksByDate } from "@/lib/scheduled-tasks";

function todayWibString() {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default async function CalendarPage() {
  const selectedDate = todayWibString();
  const userId = await getAuthorizedUserId();
  const [tasks, todayEntries, kuliahSnapshot] = await Promise.all([
    userId ? getScheduledTasksByDate(selectedDate, userId) : Promise.resolve([]),
    userId ? loadDailyEntries(userId, selectedDate) : Promise.resolve({}),
    loadKuliahSnapshotFromSupabase(userId ?? undefined),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
          Schedule &amp; Academic Deadlines
        </p>
        <h2 className="mt-1 text-[32px] font-bold tracking-[-0.02em] text-foreground">
          Schedule
        </h2>
        <p className="mt-2 text-base text-muted">
          Pantau jadwal mata kuliah, tenggat Tugas, UTS, UAS, dan jadwal harian Anda — centang langsung agar tidak ada yang terlewat.
        </p>
      </header>
      <CalendarPlanner
        initialDate={selectedDate}
        initialTasks={tasks}
        initialCompletedByDate={{ [selectedDate]: todayEntries }}
        initialKuliahSnapshot={kuliahSnapshot}
      />
    </div>
  );
}

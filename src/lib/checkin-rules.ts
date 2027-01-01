import {
  getJakartaWeekDatesMondayToSunday,
  getJakartaWeekStartMonday,
  isFridayInJakarta,
  toJakartaDateIso,
} from "@/lib/date-utils";

export type CheckinRecurrence = "daily" | "weekly_monday_reset" | "friday_only";

export function isCheckinRecurrence(value: unknown): value is CheckinRecurrence {
  return (
    value === "daily" ||
    value === "weekly_monday_reset" ||
    value === "friday_only"
  );
}

/**
 * Legacy default check-in items removed from active defaults/seeds.
 * Historical DB rows remain untouched; these are only excluded from active defaults.
 */
export const LEGACY_DEFAULT_CHECKIN_LABELS = new Set<string>([
  "15-minute meditation",
  "write 3 gratitude notes",
  "review top priorities",
  "drink 2l of water",
]);

export function isLegacyDefaultCheckinLabel(label: string): boolean {
  return LEGACY_DEFAULT_CHECKIN_LABELS.has(label.trim().toLowerCase());
}

export interface DefaultCheckinItem {
  id: string;
  label: string;
  category: string;
  description: string;
  window: string;
  recurrence: CheckinRecurrence;
  color: string;
}

export const DEFAULT_CHECKIN_ITEMS: DefaultCheckinItem[] = [
  {
    id: "checkin-olahraga-pagi",
    label: "Olahraga pagi",
    category: "Kesehatan",
    description:
      "Gerak ringan atau olahraga pagi + persiapan sebelum memulai sesi kerja.",
    window: "Pagi (~06.00–07.30)",
    recurrence: "daily",
    color: "#47626c",
  },
  {
    id: "checkin-kerja-istirahat",
    label: "Sesi kerja & istirahat/sholat/makan (08.30–16.00)",
    category: "Kerja",
    description:
      "Kerja Sesi 1 (08.30–12.00), istirahat/sholat/makan (12.00–13.00), dan Kerja Sesi 2 (13.00–16.00).",
    window: "08.30–16.00",
    recurrence: "daily",
    color: "#3f72af",
  },
  {
    id: "checkin-task-pribadi",
    label: "Task pribadi / riset (Kaggle & riset mandiri)",
    category: "Riset",
    description:
      "Alokasi fokus santai untuk riset Lomba Kaggle, eksperimen, atau riset mandiri.",
    window: "19.30–20.30",
    recurrence: "daily",
    color: "#7d6a8b",
  },
  {
    id: "checkin-tidur-tepat-waktu",
    label: "Tidur tepat waktu (~22.00)",
    category: "Kesehatan",
    description:
      "Akhiri layar dan mulai istirahat malam sekitar pukul 22.00 WIB agar energi terjaga.",
    window: "~22.00",
    recurrence: "daily",
    color: "#5b7f68",
  },
  {
    id: "checkin-kuliah-mingguan",
    label: "Tugas, UTS, UAS, atau materi yang belum ada di PC",
    category: "Kuliah",
    description:
      "Cek & lengkapi tugas, UTS, UAS, atau materi kuliah yang belum tersimpan di PC. Jika sudah dicentang di minggu berjalan (Senin–Minggu), status bertahan hingga reset otomatis setiap Senin (WIB).",
    window: "Mingguan • Reset Senin",
    recurrence: "weekly_monday_reset",
    color: "#a16f54",
  },
  {
    id: "checkin-tahlil-jumat",
    label: "Tahlil",
    category: "Ibadah",
    description:
      "Bacaan Tahlil & doa khusus hari Jumat (hanya muncul pada hari Jumat WIB).",
    window: "Khusus Jumat (WIB)",
    recurrence: "friday_only",
    color: "#0d9488",
  },
];

export interface DailyRoutineBlock {
  id: string;
  timeRange: string;
  title: string;
  note: string;
  tone: "morning" | "work" | "break" | "focus" | "free" | "sleep";
}

/**
 * Flexible, non-rigid daily routine guide displayed alongside the check-in list.
 */
export const DAILY_ROUTINE_SCHEDULE: DailyRoutineBlock[] = [
  {
    id: "routine-morning",
    timeRange: "Pagi (~06.00–07.30)",
    title: "Olahraga pagi + persiapan",
    note: "Mulai hari dengan gerak ringan, mandi, dan sarapan santai.",
    tone: "morning",
  },
  {
    id: "routine-work-1",
    timeRange: "08.30–12.00",
    title: "Kerja (Sesi 1)",
    note: "Fokus utama pekerjaan pagi hingga menjelang siang.",
    tone: "work",
  },
  {
    id: "routine-break",
    timeRange: "12.00–13.00",
    title: "Istirahat, sholat, makan",
    note: "Jeda penuh untuk makan siang, ibadah, dan reset energi.",
    tone: "break",
  },
  {
    id: "routine-work-2",
    timeRange: "13.00–16.00",
    title: "Kerja (Sesi 2)",
    note: "Lanjutkan eksekusi, kolaborasi, dan penutupan pekerjaan.",
    tone: "work",
  },
  {
    id: "routine-personal",
    timeRange: "19.30–20.30",
    title: "Task pribadi (riset Lomba Kaggle, riset mandiri, dll.)",
    note: "Eksplorasi proyek pribadi, eksperimen ML, atau catatan riset.",
    tone: "focus",
  },
  {
    id: "routine-free",
    timeRange: "20.30–21.30",
    title: "Free / waktu santai",
    note: "Waktu bebas tanpa target — baca santai, hiburan, atau relaksasi.",
    tone: "free",
  },
  {
    id: "routine-sleep",
    timeRange: "22.00",
    title: "Tidur",
    note: "Istirahat malam untuk pemulihan optimal (fleksibel sesuai kondisi).",
    tone: "sleep",
  },
];

/**
 * Determines whether a check-in item with the given recurrence should appear
 * on the specified date in Asia/Jakarta (WIB).
 */
export function isCheckinItemVisibleForDate(
  recurrence: CheckinRecurrence,
  dateOrIso: Date | string,
): boolean {
  if (recurrence === "friday_only") {
    return isFridayInJakarta(dateOrIso);
  }
  return true;
}

/**
 * Returns the canonical YYYY-MM-DD storage date for an item:
 * - `daily` and `friday_only`: the date itself (WIB)
 * - `weekly_monday_reset`: the Monday of the current Monday–Sunday week (WIB),
 *   so completion persists Mon–Sun and resets automatically on the next Monday.
 */
export function getCheckinStorageDateForItem(
  recurrence: CheckinRecurrence,
  dateOrIso: Date | string,
): string {
  const iso = toJakartaDateIso(dateOrIso);
  if (recurrence === "weekly_monday_reset") {
    return getJakartaWeekStartMonday(iso);
  }
  return iso;
}

export function getRecurrenceBadgeLabel(recurrence: CheckinRecurrence): string {
  switch (recurrence) {
    case "weekly_monday_reset":
      return "Mingguan • Reset Senin";
    case "friday_only":
      return "Khusus Jumat";
    case "daily":
    default:
      return "Harian";
  }
}

export interface ResolvableCheckinItem {
  id: string;
  label: string;
  recurrence?: CheckinRecurrence;
}

/**
 * Resolves visibility and completion state for a list of check-in items on a given WIB date.
 * - Filters out `friday_only` items on Saturday–Thursday (WIB).
 * - Resolves `weekly_monday_reset` completion from the current Monday–Sunday week (WIB),
 *   preferring the canonical Monday key and falling back to any checked day in the same week.
 */
export function resolveCheckinItemsForDate<T extends ResolvableCheckinItem>(
  items: T[],
  dateOrIso: Date | string,
  dailyEntries: Record<string, boolean>,
  weeklyEntriesByDate: Record<string, Record<string, boolean>> = {},
): Array<T & { recurrence: CheckinRecurrence; completed: boolean; effectiveDate: string }> {
  const dateIso = toJakartaDateIso(dateOrIso);
  const weekStartMonday = getJakartaWeekStartMonday(dateIso);
  const weekDates = getJakartaWeekDatesMondayToSunday(dateIso);

  return items
    .filter((item) => {
      const rec: CheckinRecurrence = item.recurrence ?? "daily";
      return isCheckinItemVisibleForDate(rec, dateIso);
    })
    .map((item) => {
      const rec: CheckinRecurrence = item.recurrence ?? "daily";
      const effectiveDate = getCheckinStorageDateForItem(rec, dateIso);

      let completed = false;
      if (rec === "weekly_monday_reset") {
        const mondayBucket = weeklyEntriesByDate[weekStartMonday] ?? {};
        if (item.id in mondayBucket) {
          completed = Boolean(mondayBucket[item.id]);
        } else if (item.label in mondayBucket) {
          completed = Boolean(mondayBucket[item.label]);
        } else {
          // Backward compatibility: if checked on another day within the same Mon-Sun week
          completed = weekDates.some((d) => {
            const bucket = weeklyEntriesByDate[d];
            if (!bucket) return false;
            return Boolean(bucket[item.id] || bucket[item.label]);
          });
        }
      } else {
        if (item.id in dailyEntries) {
          completed = Boolean(dailyEntries[item.id]);
        } else if (item.label in dailyEntries) {
          completed = Boolean(dailyEntries[item.label]);
        }
      }

      return {
        ...item,
        recurrence: rec,
        completed,
        effectiveDate,
      };
    });
}

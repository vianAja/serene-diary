import type {
  CourseItemKind,
  PersistedKuliahCourse,
  PersistedKuliahItem,
  PersistedKuliahSnapshot,
} from "@/lib/kuliah-types";

export type KuliahWeekSelection = "current" | "tasks" | "all" | number;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const TZ_OFFSETS_MS: Record<string, number> = {
  WIB: 7 * 60 * 60 * 1000,
  WITA: 8 * 60 * 60 * 1000,
  WIT: 9 * 60 * 60 * 1000,
};

const MONTH_NAME_TO_INDEX: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agu: 7,
  agt: 7,
  agustus: 7,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  nop: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11,
};

const KIND_PRIORITY: Record<CourseItemKind, number> = {
  uts: 0,
  uas: 1,
  assignment: 2,
  quiz: 3,
  cbt: 4,
  vicon: 5,
  material: 6,
};

export function isTaskKind(kind: CourseItemKind): boolean {
  return (
    kind === "assignment" ||
    kind === "uts" ||
    kind === "uas" ||
    kind === "quiz" ||
    kind === "cbt" ||
    kind === "vicon"
  );
}

export function getKindLabel(kind: CourseItemKind): string {
  switch (kind) {
    case "material":
      return "Materi";
    case "assignment":
      return "Tugas";
    case "uts":
      return "UTS";
    case "uas":
      return "UAS";
    case "vicon":
      return "Vicon";
    case "quiz":
      return "Kuis";
    case "cbt":
      return "CBT";
  }
}

export function mergeCompletionState(
  existingManualDone: boolean,
  incomingEdlinkDone: boolean,
): {
  manualDone: boolean;
  edlinkDone: boolean;
  isCompleted: boolean;
} {
  const manualDone = Boolean(existingManualDone);
  const edlinkDone = Boolean(incomingEdlinkDone);
  return {
    manualDone,
    edlinkDone,
    isCompleted: manualDone || edlinkDone,
  };
}

function endOfWibDayMs(year: number, monthIndex: number, day: number): number | null {
  const check = new Date(Date.UTC(year, monthIndex, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== monthIndex ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Date.UTC(year, monthIndex, day, 23, 59, 59, 999) - WIB_OFFSET_MS;
}

function timestampToEndOfWibDayMs(ms: number): number {
  const wib = new Date(ms + WIB_OFFSET_MS);
  return (
    Date.UTC(
      wib.getUTCFullYear(),
      wib.getUTCMonth(),
      wib.getUTCDate(),
      23,
      59,
      59,
      999,
    ) - WIB_OFFSET_MS
  );
}

export function getDeadlineCutoffMs(
  item: Pick<PersistedKuliahItem, "deadlineIso" | "deadline">,
): number | null {
  const iso = item.deadlineIso?.trim();
  if (iso) {
    const dateOnly = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) {
      return endOfWibDayMs(
        Number.parseInt(dateOnly[1], 10),
        Number.parseInt(dateOnly[2], 10) - 1,
        Number.parseInt(dateOnly[3], 10),
      );
    }
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) {
      return timestampToEndOfWibDayMs(parsed);
    }
  }

  const raw = item.deadline?.trim();
  if (!raw) return null;

  const isoOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoOnly) {
    return endOfWibDayMs(
      Number.parseInt(isoOnly[1], 10),
      Number.parseInt(isoOnly[2], 10) - 1,
      Number.parseInt(isoOnly[3], 10),
    );
  }

  const match = raw.match(
    /(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})(?:[\s,]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?(?:\s*(WIB|WITA|WIT))?/i,
  );
  if (!match) return null;

  const day = Number.parseInt(match[1], 10);
  const monthIndex = MONTH_NAME_TO_INDEX[match[2].toLowerCase()];
  const year = Number.parseInt(match[3], 10);
  if (monthIndex === undefined) return null;

  const baseDayEnd = endOfWibDayMs(year, monthIndex, day);
  if (baseDayEnd === null) return null;

  if (match[4] !== undefined && match[5] !== undefined) {
    const hour = Number.parseInt(match[4], 10);
    const minute = Number.parseInt(match[5], 10);
    const second = match[6] !== undefined ? Number.parseInt(match[6], 10) : 0;
    if (hour <= 23 && minute <= 59 && second <= 59) {
      const tzOffset = TZ_OFFSETS_MS[(match[7] ?? "WIB").toUpperCase()] ?? WIB_OFFSET_MS;
      const exactMs = Date.UTC(year, monthIndex, day, hour, minute, second) - tzOffset;
      return timestampToEndOfWibDayMs(exactMs);
    }
  }

  return baseDayEnd;
}

export function extractWibDateIso(
  item: Pick<PersistedKuliahItem, "deadlineIso" | "deadline" | "itemDate">,
): string | null {
  if (item.itemDate && /^\d{4}-\d{2}-\d{2}$/.test(item.itemDate)) {
    return item.itemDate;
  }

  const iso = item.deadlineIso?.trim();
  if (iso) {
    const dateOnly = iso.match(/^(\d{4}-\d{2}-\d{2})/);
    if (dateOnly) {
      const parsed = Date.parse(iso);
      if (Number.isFinite(parsed)) {
        const wib = new Date(parsed + WIB_OFFSET_MS);
        return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, "0")}-${String(wib.getUTCDate()).padStart(2, "0")}`;
      }
      return dateOnly[1];
    }
  }

  const cutoff = getDeadlineCutoffMs(item);
  if (cutoff === null) return null;
  const wib = new Date(cutoff + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, "0")}-${String(wib.getUTCDate()).padStart(2, "0")}`;
}

export function isDeadlineActive(
  item: Pick<PersistedKuliahItem, "deadlineIso" | "deadline">,
  nowMs: number = Date.now(),
): boolean {
  const cutoffMs = getDeadlineCutoffMs(item);
  return cutoffMs !== null && nowMs <= cutoffMs;
}

/**
 * Mirrors Bot Alya's kuliah-tracker visibility rule:
 * - "current": active session items + previous-session Tugas/UTS/UAS/Vicon/Quiz/CBT
 *   whose deadline has not yet passed (inclusive end of WIB day).
 * - "tasks": all Tugas/UTS/UAS/Vicon/Quiz/CBT across sessions (active or completed).
 * - "all": every synced item across all sessions.
 * - number: specific session number.
 */
export function shouldIncludeKuliahItem(
  item: PersistedKuliahItem,
  selection: KuliahWeekSelection,
  activeSession: number,
  nowMs: number = Date.now(),
): boolean {
  if (selection === "all") return true;
  if (selection === "tasks") return isTaskKind(item.kind);
  if (selection === "current") {
    if (item.session === activeSession) return true;
    if (item.session < activeSession && isTaskKind(item.kind)) {
      return isDeadlineActive(item, nowMs);
    }
    return false;
  }
  return item.session === selection;
}

export function sortKuliahItems(
  items: PersistedKuliahItem[],
  showAllWeeks: boolean,
): PersistedKuliahItem[] {
  return [...items].sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    if (a.kind !== b.kind) {
      const diff = (KIND_PRIORITY[a.kind] ?? 9) - (KIND_PRIORITY[b.kind] ?? 9);
      if (diff !== 0) return diff;
    }
    if (!showAllWeeks && isTaskKind(a.kind)) {
      const aCutoff = getDeadlineCutoffMs(a);
      const bCutoff = getDeadlineCutoffMs(b);
      if (aCutoff !== null && bCutoff !== null && aCutoff !== bCutoff) {
        return aCutoff - bCutoff;
      }
      if ((aCutoff !== null) !== (bCutoff !== null)) {
        return aCutoff !== null ? -1 : 1;
      }
    }
    if (a.session !== b.session) {
      return showAllWeeks ? b.session - a.session : a.session - b.session;
    }
    return a.title.localeCompare(b.title, "id");
  });
}

export type KuliahCourseView = {
  course: PersistedKuliahCourse;
  items: PersistedKuliahItem[];
  totalCount: number;
  completedCount: number;
  pendingCount: number;
  pendingTasksCount: number;
  allDone: boolean;
};

export function buildKuliahWeeklyView(
  snapshot: PersistedKuliahSnapshot,
  selection: KuliahWeekSelection = "current",
  nowMs: number = Date.now(),
) {
  const activeSession = snapshot.currentSession || 1;
  const showAll = selection === "all";

  const courses: KuliahCourseView[] = snapshot.courses.map((course) => {
    const filtered = course.items.filter((item) =>
      shouldIncludeKuliahItem(item, selection, activeSession, nowMs),
    );
    const sorted = sortKuliahItems(filtered, showAll);
    const completedCount = sorted.filter((i) => i.isCompleted).length;
    const pendingCount = sorted.length - completedCount;
    const pendingTasksCount = sorted.filter(
      (i) => !i.isCompleted && isTaskKind(i.kind),
    ).length;

    return {
      course,
      items: sorted,
      totalCount: sorted.length,
      completedCount,
      pendingCount,
      pendingTasksCount,
      allDone: pendingCount === 0,
    };
  });

  courses.sort((a, b) => {
    if (a.allDone !== b.allDone) return a.allDone ? 1 : -1;
    if (a.pendingTasksCount !== b.pendingTasksCount) {
      return b.pendingTasksCount - a.pendingTasksCount;
    }
    if (a.pendingCount !== b.pendingCount) {
      return b.pendingCount - a.pendingCount;
    }
    return a.course.name.localeCompare(b.course.name, "id");
  });

  const totalItems = courses.reduce((sum, c) => sum + c.totalCount, 0);
  const completedItems = courses.reduce((sum, c) => sum + c.completedCount, 0);
  const pendingItems = courses.reduce((sum, c) => sum + c.pendingCount, 0);
  const pendingTasks = courses.reduce((sum, c) => sum + c.pendingTasksCount, 0);

  return {
    activeSession,
    totalCourses: courses.length,
    totalItems,
    completedItems,
    pendingItems,
    pendingTasks,
    courses,
  };
}

export type KuliahScheduleEvent = {
  id: string;
  itemId: string;
  classId: string;
  courseName: string;
  classCode: string;
  lecturer: string;
  kind: CourseItemKind;
  kindLabel: string;
  session: number;
  title: string;
  deadline: string;
  deadlineIso: string;
  eventDate: string; // YYYY-MM-DD (WIB)
  url: string;
  edlinkDone: boolean;
  manualDone: boolean;
  isCompleted: boolean;
  isActiveDeadline: boolean;
};

export function extractKuliahScheduleEvents(
  snapshot: PersistedKuliahSnapshot,
  nowMs: number = Date.now(),
): KuliahScheduleEvent[] {
  const events: KuliahScheduleEvent[] = [];

  for (const course of snapshot.courses) {
    for (const item of course.items) {
      if (!isTaskKind(item.kind)) {
        continue;
      }

      const eventDate = extractWibDateIso(item);
      if (!eventDate) {
        continue;
      }

      events.push({
        id: `kuliah-event:${item.id}`,
        itemId: item.id,
        classId: course.classId,
        courseName: course.name,
        classCode: course.classCode,
        lecturer: course.lecturer,
        kind: item.kind,
        kindLabel: getKindLabel(item.kind),
        session: item.session,
        title: item.title,
        deadline: item.deadline || eventDate,
        deadlineIso: item.deadlineIso || eventDate,
        eventDate,
        url: item.url || course.url,
        edlinkDone: item.edlinkDone,
        manualDone: item.manualDone,
        isCompleted: item.isCompleted,
        isActiveDeadline: isDeadlineActive(item, nowMs),
      });
    }
  }

  events.sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    const dateDiff = a.eventDate.localeCompare(b.eventDate);
    if (dateDiff !== 0) return dateDiff;
    return (KIND_PRIORITY[a.kind] ?? 9) - (KIND_PRIORITY[b.kind] ?? 9);
  });

  return events;
}

import assert from "node:assert/strict";
import test from "node:test";
import type { PersistedKuliahSnapshot } from "../kuliah-types";
import {
  buildKuliahWeeklyView,
  extractKuliahScheduleEvents,
  extractWibDateIso,
  mergeCompletionState,
  shouldIncludeKuliahItem,
} from "../kuliah-view";

const sampleSnapshot: PersistedKuliahSnapshot = {
  userId: "najwanoctavian@gmail.com",
  version: 1,
  updatedAt: "2026-12-19T08:02:26+07:00",
  updatedAtMs: 1797642146288,
  semester: 1,
  semesterLabel: "Semester 1",
  academicPeriod: "2026/2027 Ganjil",
  currentSession: 9,
  availableSessions: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  storageMode: "supabase_compat",
  courses: [
    {
      classId: "2330551",
      name: "PTKI",
      classCode: "IF103",
      semester: 1,
      lecturer: "Mia Handini",
      url: "https://kuliah.unsia.ac.id/panel/classes/2330551/",
      items: [
        {
          id: "assignment:2330551:6:9396084",
          classId: "2330551",
          courseName: "PTKI",
          classCode: "IF103",
          lecturer: "Mia Handini",
          kind: "assignment",
          session: 6,
          title: "Tugas_PTKI",
          deadline: "31 Januari 2027, 23:59 WIB",
          deadlineIso: "2027-01-31T23:59:00+07:00",
          itemDate: "2027-01-31",
          url: "https://kuliah.unsia.ac.id/panel/classes/2330551/sections/34703684/9396084/",
          edlinkDone: false,
          manualDone: false,
          isCompleted: false,
        },
        {
          id: "uts:2330551:8:9526629",
          classId: "2330551",
          courseName: "PTKI",
          classCode: "IF103",
          lecturer: "Mia Handini",
          kind: "uts",
          session: 8,
          title: "UTS PTKI",
          deadline: "20 Desember 2026, 23:59 WIB",
          deadlineIso: "2026-12-20T23:59:00+07:00",
          itemDate: "2026-12-20",
          url: "https://kuliah.unsia.ac.id/panel/classes/2330551/sections/34703686/9526629/",
          edlinkDone: false,
          manualDone: false,
          isCompleted: false,
        },
        {
          id: "assignment:2330551:2:old",
          classId: "2330551",
          courseName: "PTKI",
          classCode: "IF103",
          lecturer: "Mia Handini",
          kind: "assignment",
          session: 2,
          title: "Tugas Lama",
          deadline: "8 November 2026, 12:00 WIB",
          deadlineIso: "2026-11-08T12:00:00+07:00",
          itemDate: "2026-11-08",
          url: "https://kuliah.unsia.ac.id/panel/classes/2330551/old",
          edlinkDone: true,
          manualDone: false,
          isCompleted: true,
        },
      ],
    },
  ],
};

test("includes previous-session Tugas/UTS/UAS whose deadline has not yet passed", () => {
  const nowMs = Date.parse("2026-12-19T09:00:00+07:00");
  const view = buildKuliahWeeklyView(sampleSnapshot, "current", nowMs);

  assert.equal(view.totalItems, 2);
  const titles = view.courses[0].items.map((i) => i.title);
  assert.deepEqual(titles, ["UTS PTKI", "Tugas_PTKI"]);

  // Expired previous-session assignment must not appear in current week view
  const oldItem = sampleSnapshot.courses[0].items[2];
  assert.equal(shouldIncludeKuliahItem(oldItem, "current", 9, nowMs), false);
});

test("mergeCompletionState never resets manual check when Edlink sync returns done=false", () => {
  const preserved = mergeCompletionState(true, false);
  assert.equal(preserved.manualDone, true);
  assert.equal(preserved.edlinkDone, false);
  assert.equal(preserved.isCompleted, true);

  const syncedDone = mergeCompletionState(false, true);
  assert.equal(syncedDone.manualDone, false);
  assert.equal(syncedDone.edlinkDone, true);
  assert.equal(syncedDone.isCompleted, true);
});

test("extracts WIB schedule dates accurately for Schedule calendar", () => {
  const nowMs = Date.parse("2026-12-19T09:00:00+07:00");
  const events = extractKuliahScheduleEvents(sampleSnapshot, nowMs);
  assert.equal(events.length, 3);
  assert.equal(extractWibDateIso({ deadlineIso: "2026-12-20T23:59:00+07:00" }), "2026-12-20");
  assert.equal(events[0].eventDate, "2026-12-20");
  assert.equal(events[0].isActiveDeadline, true);
});

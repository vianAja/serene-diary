import assert from "node:assert/strict";
import test from "node:test";
import {
  DAILY_ROUTINE_SCHEDULE,
  DEFAULT_CHECKIN_ITEMS,
  getCheckinStorageDateForItem,
  isCheckinItemVisibleForDate,
  isLegacyDefaultCheckinLabel,
  resolveCheckinItemsForDate,
} from "../checkin-rules";
import {
  getJakartaDateString,
  getJakartaWeekday,
  getJakartaWeekStartMonday,
  isFridayInJakarta,
} from "../date-utils";
import { mergeActiveTemplateTasks } from "../template-storage";

test("WIB timezone conversion handles UTC midnight boundary accurately", () => {
  // 2027-01-03T17:30:00Z is Sunday in UTC, but Monday 2027-01-04 00:30 WIB
  const sundayUtcMondayWib = new Date("2027-01-03T17:30:00Z");
  assert.equal(getJakartaDateString(sundayUtcMondayWib), "2027-01-04");
  assert.equal(getJakartaWeekday(sundayUtcMondayWib), 1); // Monday
  assert.equal(getJakartaWeekStartMonday(sundayUtcMondayWib), "2027-01-04");

  // 2027-01-07T17:05:00Z is Thursday in UTC, but Friday 2027-01-08 00:05 WIB
  const thursdayUtcFridayWib = new Date("2027-01-07T17:05:00Z");
  assert.equal(getJakartaDateString(thursdayUtcFridayWib), "2027-01-08");
  assert.equal(isFridayInJakarta(thursdayUtcFridayWib), true);

  // 2027-01-08T16:59:00Z is Friday 23:59 WIB
  assert.equal(isFridayInJakarta(new Date("2027-01-08T16:59:00Z")), true);
  // 2027-01-08T17:01:00Z is Saturday 00:01 WIB
  assert.equal(isFridayInJakarta(new Date("2027-01-08T17:01:00Z")), false);
});

test("weekly_monday_reset persists Mon -> Tue..Sun and auto-resets on next Monday (WIB)", () => {
  const kuliahItem = DEFAULT_CHECKIN_ITEMS.find(
    (item) => item.recurrence === "weekly_monday_reset",
  );
  if (!kuliahItem) {
    assert.fail("weekly_monday_reset kuliah item must exist");
  }

  // Week 1: Monday 2027-01-04 through Sunday 2027-01-10
  const monday = "2027-01-04";
  const tuesday = "2027-01-05";
  const thursday = "2027-01-07";
  const sunday = "2027-01-10";
  const nextMonday = "2027-01-11";

  // Storage key for any day in Week 1 resolves to Monday 2027-01-04
  assert.equal(getCheckinStorageDateForItem("weekly_monday_reset", monday), monday);
  assert.equal(getCheckinStorageDateForItem("weekly_monday_reset", tuesday), monday);
  assert.equal(getCheckinStorageDateForItem("weekly_monday_reset", sunday), monday);
  assert.equal(getCheckinStorageDateForItem("weekly_monday_reset", nextMonday), nextMonday);

  // User checks the item on Monday -> stored under Monday key
  const weeklyEntriesByDate: Record<string, Record<string, boolean>> = {
    [monday]: { [kuliahItem.id]: true },
  };

  // Remains checked on Tuesday, Thursday, and Sunday
  for (const day of [monday, tuesday, thursday, sunday]) {
    const resolvedItems: Array<{ completed: boolean }> = resolveCheckinItemsForDate(
      [kuliahItem],
      day,
      {},
      weeklyEntriesByDate,
    );
    assert.equal(resolvedItems.length, 1);
    assert.equal(resolvedItems[0].completed, true, `Should stay checked on ${day}`);
  }

  // Automatically resets to unchecked on next Monday (2027-01-11)
  const resolvedNextMonday = resolveCheckinItemsForDate(
    [kuliahItem],
    nextMonday,
    {},
    weeklyEntriesByDate,
  );
  assert.equal(resolvedNextMonday.length, 1);
  assert.equal(
    resolvedNextMonday[0].completed,
    false,
    "Should reset to unchecked on next Monday",
  );
});

test("friday_only item (Tahlil) appears only on Friday WIB and is hidden Sat–Thu", () => {
  const tahlil = DEFAULT_CHECKIN_ITEMS.find(
    (item) => item.recurrence === "friday_only",
  );
  if (!tahlil) {
    assert.fail("friday_only Tahlil item must exist");
  }
  assert.equal(tahlil.label, "Tahlil");

  // 2027-01-04 (Mon) .. 2027-01-10 (Sun); Friday is 2027-01-08
  const nonFridays = [
    "2027-01-04", // Mon
    "2027-01-05", // Tue
    "2027-01-06", // Wed
    "2027-01-07", // Thu
    "2027-01-09", // Sat
    "2027-01-10", // Sun
  ];

  for (const day of nonFridays) {
    assert.equal(isCheckinItemVisibleForDate("friday_only", day), false);
    const resolved = resolveCheckinItemsForDate(DEFAULT_CHECKIN_ITEMS, day, {});
    assert.equal(
      resolved.some((i) => i.id === tahlil.id),
      false,
      `Tahlil must NOT appear on ${day}`,
    );
  }

  // Friday 2027-01-08 WIB
  assert.equal(isCheckinItemVisibleForDate("friday_only", "2027-01-08"), true);
  const fridayResolved = resolveCheckinItemsForDate(
    DEFAULT_CHECKIN_ITEMS,
    "2027-01-08",
    {},
  );
  assert.equal(
    fridayResolved.some((i) => i.id === tahlil.id),
    true,
    "Tahlil MUST appear on Friday WIB",
  );
});

test("legacy 4 default items are removed from defaults and filtered from active templates", () => {
  const legacyLabels = [
    "15-minute meditation",
    "Write 3 gratitude notes",
    "Review top priorities",
    "Drink 2L of water",
  ];

  for (const label of legacyLabels) {
    assert.equal(isLegacyDefaultCheckinLabel(label), true);
    assert.equal(
      DEFAULT_CHECKIN_ITEMS.some(
        (item) => item.label.toLowerCase() === label.toLowerCase(),
      ),
      false,
    );
  }

  // Even if an old template in DB only has the 4 legacy items, mergeActiveTemplateTasks
  // filters them out and falls back to the new defaults without destroying DB history.
  const merged = mergeActiveTemplateTasks([
    {
      id: "old-tpl",
      name: "Morning Routine",
      description: "",
      focus: "",
      color: "#47626c",
      shortLabel: "AM",
      frequency: "Daily",
      active: true,
      items: legacyLabels.map((label, idx) => ({
        id: `old-${idx}`,
        label,
        category: "Health",
        description: "",
        window: "",
      })),
    },
  ]);

  assert.equal(merged.length, DEFAULT_CHECKIN_ITEMS.length);
  for (const label of legacyLabels) {
    assert.equal(
      merged.some((t) => t.label.toLowerCase() === label.toLowerCase()),
      false,
    );
  }

  assert.equal(DAILY_ROUTINE_SCHEDULE.length, 7);
});

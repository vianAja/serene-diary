/**
 * Timezone-safe date utilities anchored to WIB (Asia/Jakarta, UTC+07:00).
 * Avoids UTC vs WIB date drift on servers running in UTC.
 */

export const JAKARTA_TIMEZONE = "Asia/Jakarta";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Returns YYYY-MM-DD in Asia/Jakarta (WIB) for the given Date (default: now).
 */
export function getJakartaDateString(date: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: JAKARTA_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
    if (ISO_DATE_RE.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to fixed UTC+7 offset (Indonesia WIB has no DST)
  }

  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Normalizes a Date or YYYY-MM-DD string to a validated YYYY-MM-DD string in WIB.
 */
export function toJakartaDateIso(dateOrIso: Date | string): string {
  if (typeof dateOrIso === "string") {
    const trimmed = dateOrIso.trim();
    if (ISO_DATE_RE.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return getJakartaDateString(parsed);
    }
    return getJakartaDateString(new Date());
  }
  return getJakartaDateString(dateOrIso);
}

/**
 * Parses a YYYY-MM-DD date string into a UTC-midnight Date object for safe calendar arithmetic.
 */
function parseIsoDateUtc(isoDate: string): Date {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    const fallback = getJakartaDateString(new Date());
    const [y, m, d] = fallback.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDateIso(utcDate: Date): string {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns weekday number in Asia/Jakarta:
 * 0 = Sunday, 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday.
 */
export function getJakartaWeekday(dateOrIso: Date | string): number {
  const iso = toJakartaDateIso(dateOrIso);
  return parseIsoDateUtc(iso).getUTCDay();
}

/**
 * Returns true if the given Date or YYYY-MM-DD falls on Friday in Asia/Jakarta (WIB).
 */
export function isFridayInJakarta(dateOrIso: Date | string): boolean {
  return getJakartaWeekday(dateOrIso) === 5;
}

/**
 * Returns YYYY-MM-DD of the Monday starting the Monday–Sunday week
 * that contains the given Date or YYYY-MM-DD in Asia/Jakarta (WIB).
 */
export function getJakartaWeekStartMonday(dateOrIso: Date | string): string {
  const iso = toJakartaDateIso(dateOrIso);
  const utcDate = parseIsoDateUtc(iso);
  const dayOfWeek = utcDate.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  utcDate.setUTCDate(utcDate.getUTCDate() - offsetFromMonday);
  return formatUtcDateIso(utcDate);
}

/**
 * Returns the 7 ISO dates (Monday through Sunday) for the WIB week containing dateOrIso.
 */
export function getJakartaWeekDatesMondayToSunday(dateOrIso: Date | string): string[] {
  const mondayIso = getJakartaWeekStartMonday(dateOrIso);
  const monday = parseIsoDateUtc(mondayIso);
  return Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + idx);
    return formatUtcDateIso(d);
  });
}

/**
 * Formats a Date in Asia/Jakarta timezone.
 */
export function formatJakartaDate(
  date: Date = new Date(),
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  },
  locale = "id-ID",
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: JAKARTA_TIMEZONE,
  }).format(date);
}

import crypto from "node:crypto";
import type {
  CourseItemKind,
  CourseScheduleInfo,
  CourseSessionInfo,
  CourseViconInfo,
  EdlinkStatusSnapshot,
  RawEdlinkCourse,
  RawEdlinkCourseItem,
} from "@/lib/kuliah-types";

const ALLOWED_ITEM_KINDS = new Set<CourseItemKind>([
  "material",
  "assignment",
  "uts",
  "uas",
  "vicon",
  "quiz",
  "cbt",
]);

const ALLOWED_VICON_KINDS = new Set<NonNullable<CourseViconInfo["kind"]>>([
  "vicon",
  "quiz",
  "cbt",
]);

const MAX_COURSES = 100;
const MAX_ITEMS_PER_COURSE = 500;
const MAX_TOTAL_ITEMS = 3000;
const MAX_STRING_LEN = 2000;
const MIN_SYNC_SECRET_LENGTH = 32;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOST_HEADER_REGEX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
const DISALLOWED_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SYNC_SECRET_PLACEHOLDER_RE =
  /^(?:replace-with-|your-|example-)|placeholder|changeme/i;

export function isStrongSyncSecret(secret: string): boolean {
  const trimmed = secret.trim();
  if (trimmed.length < MIN_SYNC_SECRET_LENGTH) {
    return false;
  }
  if (SYNC_SECRET_PLACEHOLDER_RE.test(trimmed)) {
    return false;
  }
  return true;
}

export type SyncOriginValidationResult =
  | { ok: true; allowedOrigin: string | null }
  | { ok: false; status: 403; error: string };

/**
 * Resolves allowed origins for /api/kuliah/sync from environment variables.
 * Never returns wildcard "*".
 */
export function resolveAllowedSyncOrigins(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const origins = new Set<string>();
  const rawList = env.KULIAH_SYNC_ALLOWED_ORIGINS ?? "";
  for (const part of rawList.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "*") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        origins.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed origin entries
    }
  }

  for (const urlCandidate of [env.NEXTAUTH_URL, env.AUTH_URL]) {
    const trimmed = urlCandidate?.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        origins.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  return Array.from(origins);
}

/**
 * Validates Origin and Host headers for /api/kuliah/sync.
 * - Non-browser server/CLI requests without an Origin header are allowed when Host is valid.
 * - Browser requests with an Origin header MUST match an explicitly allowed origin.
 * - When KULIAH_SYNC_ALLOWED_HOSTS is set, Host MUST match the allowlist.
 */
export function verifyKuliahSyncOriginAndHost(
  headers: Pick<Headers, "get">,
  env: Record<string, string | undefined> = process.env,
): SyncOriginValidationResult {
  const rawHost = headers.get("host")?.trim().toLowerCase() ?? "";
  if (rawHost && !HOST_HEADER_REGEX.test(rawHost)) {
    return { ok: false, status: 403, error: "Invalid Host header." };
  }

  const allowedHostsRaw = env.KULIAH_SYNC_ALLOWED_HOSTS?.trim() ?? "";
  if (allowedHostsRaw) {
    const allowedHosts = new Set(
      allowedHostsRaw
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    );
    if (!rawHost || !allowedHosts.has(rawHost)) {
      return { ok: false, status: 403, error: "Host is not allowed." };
    }
  }

  const rawOrigin = headers.get("origin")?.trim() ?? "";
  if (!rawOrigin) {
    return { ok: true, allowedOrigin: null };
  }

  let normalizedOrigin = "";
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false, status: 403, error: "Origin protocol is not allowed." };
    }
    normalizedOrigin = parsed.origin.toLowerCase();
  } catch {
    return { ok: false, status: 403, error: "Invalid Origin header." };
  }

  const allowedOrigins = resolveAllowedSyncOrigins(env);
  if (!allowedOrigins.includes(normalizedOrigin)) {
    return { ok: false, status: 403, error: "Origin is not allowed." };
  }

  return { ok: true, allowedOrigin: normalizedOrigin };
}

export type SyncSecretVerificationResult =
  | { ok: true }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Constant-time secret comparison using SHA-256 digests so neither secret
 * content nor secret length leaks via timing side channels.
 */
export function constantTimeSecretEquals(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Strictly verifies the Bot Alya / Kuliah sync secret from request headers.
 * Never allows bypass when KULIAH_SYNC_SECRET is empty or unset.
 */
export function verifyKuliahSyncSecret(
  headers: Pick<Headers, "get">,
  configuredSecret = process.env.KULIAH_SYNC_SECRET,
): SyncSecretVerificationResult {
  const expected = configuredSecret?.trim() ?? "";
  if (!expected || !isStrongSyncSecret(expected)) {
    return {
      ok: false,
      status: 403,
      error: "Sync endpoint is not configured with a strong secret.",
    };
  }

  const headerSecret = headers.get("x-sync-secret")?.trim() ?? "";
  const authHeader = headers.get("authorization")?.trim() ?? "";
  const bearerSecret = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const candidates = [headerSecret, bearerSecret].filter(Boolean);
  if (candidates.length === 0) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized.",
    };
  }

  for (const candidate of candidates) {
    if (constantTimeSecretEquals(candidate, expected)) {
      return { ok: true };
    }
  }

  return {
    ok: false,
    status: 401,
    error: "Unauthorized.",
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  for (const key of Object.keys(value)) {
    if (DISALLOWED_OBJECT_KEYS.has(key)) {
      return false;
    }
  }
  return true;
}

function stripControlChars(value: string): string {
  // Remove ASCII control characters except tab (0x09) and newline (0x0a)
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

function asBoundedString(value: unknown, maxLen = MAX_STRING_LEN): string | null {
  if (typeof value !== "string") return null;
  const cleaned = stripControlChars(value).trim();
  if (cleaned.length > maxLen) return null;
  return cleaned;
}

export function isSafeHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export type SnapshotValidationResult =
  | { ok: true; snapshot: EdlinkStatusSnapshot; targetUserId?: string }
  | { ok: false; error: string };

export function validateEdlinkSnapshotPayload(body: unknown): SnapshotValidationResult {
  if (!isPlainObject(body)) {
    return { ok: false, error: "Payload harus berupa objek JSON." };
  }

  if ("fromFile" in body && body.fromFile) {
    return {
      ok: false,
      error: "Mode fromFile tidak didukung di endpoint HTTP. Kirim payload JSON snapshot langsung.",
    };
  }

  let targetUserId: string | undefined;
  if (body.userId !== undefined) {
    const rawUserId = asBoundedString(body.userId, 254);
    if (!rawUserId || !EMAIL_REGEX.test(rawUserId)) {
      return { ok: false, error: "Format userId tidak valid." };
    }
    targetUserId = rawUserId.toLowerCase();
  }

  if (!Array.isArray(body.courses)) {
    return { ok: false, error: "Properti 'courses' wajib berupa array." };
  }

  if (body.courses.length > MAX_COURSES) {
    return { ok: false, error: `Jumlah mata kuliah melebihi batas maksimal (${MAX_COURSES}).` };
  }

  const version =
    body.version === undefined ? 1 : Number(body.version);
  if (!Number.isInteger(version) || version < 1 || version > 1000) {
    return { ok: false, error: "Properti 'version' harus berupa bilangan bulat positif." };
  }

  const semester =
    body.semester === undefined ? 1 : Number(body.semester);
  if (!Number.isInteger(semester) || semester < 1 || semester > 20) {
    return { ok: false, error: "Properti 'semester' tidak valid." };
  }

  const currentSession =
    body.currentSession === undefined ? 1 : Number(body.currentSession);
  if (!Number.isInteger(currentSession) || currentSession < 0 || currentSession > 100) {
    return { ok: false, error: "Properti 'currentSession' tidak valid." };
  }

  const updatedAt =
    body.updatedAt === undefined
      ? new Date().toISOString()
      : asBoundedString(body.updatedAt, 100);
  if (updatedAt === null) {
    return { ok: false, error: "Properti 'updatedAt' tidak valid." };
  }

  const updatedAtMs =
    body.updatedAtMs === undefined ? Date.now() : Number(body.updatedAtMs);
  if (!Number.isFinite(updatedAtMs) || updatedAtMs < 0) {
    return { ok: false, error: "Properti 'updatedAtMs' tidak valid." };
  }

  const semesterLabel =
    body.semesterLabel === undefined
      ? `Semester ${semester}`
      : asBoundedString(body.semesterLabel, 100);
  if (semesterLabel === null) {
    return { ok: false, error: "Properti 'semesterLabel' tidak valid." };
  }

  const academicPeriod =
    body.academicPeriod === undefined
      ? ""
      : asBoundedString(body.academicPeriod, 100);
  if (academicPeriod === null) {
    return { ok: false, error: "Properti 'academicPeriod' tidak valid." };
  }

  let availableSessions: number[] = [currentSession || 1];
  if (body.availableSessions !== undefined) {
    if (!Array.isArray(body.availableSessions) || body.availableSessions.length > 100) {
      return { ok: false, error: "Properti 'availableSessions' tidak valid." };
    }
    const parsedSessions: number[] = [];
    for (const s of body.availableSessions) {
      const num = Number(s);
      if (!Number.isInteger(num) || num < 0 || num > 100) {
        return { ok: false, error: "Elemen 'availableSessions' harus berupa bilangan bulat." };
      }
      parsedSessions.push(num);
    }
    availableSessions = parsedSessions.length > 0 ? parsedSessions : [1];
  }

  const courses: RawEdlinkCourse[] = [];
  let totalItems = 0;

  for (let cIdx = 0; cIdx < body.courses.length; cIdx += 1) {
    const rawCourse = body.courses[cIdx];
    if (!isPlainObject(rawCourse)) {
      return { ok: false, error: `courses[${cIdx}] harus berupa objek.` };
    }

    const classId = asBoundedString(
      typeof rawCourse.classId === "number" ? String(rawCourse.classId) : rawCourse.classId,
      128,
    );
    if (!classId) {
      return { ok: false, error: `courses[${cIdx}].classId wajib diisi.` };
    }

    const name = asBoundedString(rawCourse.name, 300);
    if (!name) {
      return { ok: false, error: `courses[${cIdx}].name wajib diisi.` };
    }

    const classCode =
      rawCourse.classCode === undefined ? "" : asBoundedString(rawCourse.classCode, 64);
    if (classCode === null) {
      return { ok: false, error: `courses[${cIdx}].classCode tidak valid.` };
    }

    const courseSemester =
      rawCourse.semester === undefined ? semester : Number(rawCourse.semester);
    if (!Number.isInteger(courseSemester) || courseSemester < 1 || courseSemester > 20) {
      return { ok: false, error: `courses[${cIdx}].semester tidak valid.` };
    }

    const lecturer =
      rawCourse.lecturer === undefined ? "" : asBoundedString(rawCourse.lecturer, 200);
    if (lecturer === null) {
      return { ok: false, error: `courses[${cIdx}].lecturer tidak valid.` };
    }

    const courseUrl = rawCourse.url === undefined ? "" : asBoundedString(rawCourse.url, 1000);
    if (courseUrl === null || !isSafeHttpUrl(courseUrl)) {
      return { ok: false, error: `courses[${cIdx}].url harus berupa URL http/https yang valid.` };
    }

    let schedule: CourseScheduleInfo | undefined;
    if (rawCourse.schedule !== undefined && rawCourse.schedule !== null) {
      if (!isPlainObject(rawCourse.schedule)) {
        return { ok: false, error: `courses[${cIdx}].schedule tidak valid.` };
      }
      const day =
        rawCourse.schedule.day === undefined ? undefined : asBoundedString(rawCourse.schedule.day, 64);
      const time =
        rawCourse.schedule.time === undefined ? undefined : asBoundedString(rawCourse.schedule.time, 64);
      const raw =
        rawCourse.schedule.raw === undefined ? undefined : asBoundedString(rawCourse.schedule.raw, 200);
      if (day === null || time === null || raw === null) {
        return { ok: false, error: `courses[${cIdx}].schedule berisi field tidak valid.` };
      }
      schedule = { day, time, raw };
    }

    let sessions: CourseSessionInfo[] | undefined;
    if (rawCourse.sessions !== undefined) {
      if (!Array.isArray(rawCourse.sessions) || rawCourse.sessions.length > 100) {
        return { ok: false, error: `courses[${cIdx}].sessions tidak valid.` };
      }
      sessions = [];
      for (let sIdx = 0; sIdx < rawCourse.sessions.length; sIdx += 1) {
        const rawSession = rawCourse.sessions[sIdx];
        if (!isPlainObject(rawSession)) {
          return { ok: false, error: `courses[${cIdx}].sessions[${sIdx}] tidak valid.` };
        }
        const sessionNum = Number(rawSession.session);
        if (!Number.isInteger(sessionNum) || sessionNum < 0 || sessionNum > 100) {
          return { ok: false, error: `courses[${cIdx}].sessions[${sIdx}].session tidak valid.` };
        }
        const title =
          rawSession.title === undefined ? undefined : asBoundedString(rawSession.title, 300);
        const status =
          rawSession.status === undefined ? undefined : asBoundedString(rawSession.status, 64);
        const date =
          rawSession.date === undefined ? undefined : asBoundedString(rawSession.date, 64);
        if (title === null || status === null || date === null) {
          return { ok: false, error: `courses[${cIdx}].sessions[${sIdx}] berisi field tidak valid.` };
        }
        sessions.push({ session: sessionNum, title, status, date });
      }
    }

    const rawItems = rawCourse.items ?? [];
    if (!Array.isArray(rawItems) || rawItems.length > MAX_ITEMS_PER_COURSE) {
      return {
        ok: false,
        error: `courses[${cIdx}].items harus berupa array (maks ${MAX_ITEMS_PER_COURSE}).`,
      };
    }

    const items: RawEdlinkCourseItem[] = [];
    for (let iIdx = 0; iIdx < rawItems.length; iIdx += 1) {
      totalItems += 1;
      if (totalItems > MAX_TOTAL_ITEMS) {
        return {
          ok: false,
          error: `Total item melebihi batas maksimal (${MAX_TOTAL_ITEMS}).`,
        };
      }

      const rawItem = rawItems[iIdx];
      if (!isPlainObject(rawItem)) {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}] harus berupa objek.` };
      }

      const id = asBoundedString(rawItem.id, 256);
      if (!id) {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}].id wajib diisi.` };
      }

      if (typeof rawItem.kind !== "string" || !ALLOWED_ITEM_KINDS.has(rawItem.kind as CourseItemKind)) {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}].kind tidak valid.` };
      }

      const sessionNum = rawItem.session === undefined ? 1 : Number(rawItem.session);
      if (!Number.isInteger(sessionNum) || sessionNum < 0 || sessionNum > 100) {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}].session tidak valid.` };
      }

      const title = asBoundedString(rawItem.title, 500);
      if (!title) {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}].title wajib diisi.` };
      }

      const postTitle =
        rawItem.postTitle === undefined || rawItem.postTitle === null
          ? undefined
          : asBoundedString(rawItem.postTitle, 500);
      const deadline =
        rawItem.deadline === undefined || rawItem.deadline === null
          ? undefined
          : asBoundedString(rawItem.deadline, 200);
      const deadlineIso =
        rawItem.deadlineIso === undefined || rawItem.deadlineIso === null
          ? undefined
          : asBoundedString(rawItem.deadlineIso, 100);
      if (postTitle === null || deadline === null || deadlineIso === null) {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}] berisi field string tidak valid.` };
      }

      const itemUrl = rawItem.url === undefined ? "" : asBoundedString(rawItem.url, 1000);
      if (itemUrl === null || !isSafeHttpUrl(itemUrl)) {
        return {
          ok: false,
          error: `courses[${cIdx}].items[${iIdx}].url harus berupa URL http/https yang valid.`,
        };
      }

      if (rawItem.done !== undefined && typeof rawItem.done !== "boolean") {
        return { ok: false, error: `courses[${cIdx}].items[${iIdx}].done harus berupa boolean.` };
      }

      items.push({
        id,
        kind: rawItem.kind as CourseItemKind,
        session: sessionNum,
        title,
        postTitle,
        deadline,
        deadlineIso,
        url: itemUrl,
        done: Boolean(rawItem.done),
      });
    }

    let vicons: CourseViconInfo[] | undefined;
    if (rawCourse.vicons !== undefined) {
      if (!Array.isArray(rawCourse.vicons) || rawCourse.vicons.length > MAX_ITEMS_PER_COURSE) {
        return { ok: false, error: `courses[${cIdx}].vicons tidak valid.` };
      }
      vicons = [];
      for (let vIdx = 0; vIdx < rawCourse.vicons.length; vIdx += 1) {
        totalItems += 1;
        if (totalItems > MAX_TOTAL_ITEMS) {
          return {
            ok: false,
            error: `Total item melebihi batas maksimal (${MAX_TOTAL_ITEMS}).`,
          };
        }

        const rawVicon = rawCourse.vicons[vIdx];
        if (!isPlainObject(rawVicon)) {
          return { ok: false, error: `courses[${cIdx}].vicons[${vIdx}] tidak valid.` };
        }
        const id = asBoundedString(rawVicon.id, 256);
        const title = asBoundedString(rawVicon.title, 500);
        const sessionNum = rawVicon.session === undefined ? 1 : Number(rawVicon.session);
        if (!id || !title || !Number.isInteger(sessionNum) || sessionNum < 0 || sessionNum > 100) {
          return { ok: false, error: `courses[${cIdx}].vicons[${vIdx}] wajib memiliki id, title, dan session valid.` };
        }
        const date =
          rawVicon.date === undefined || rawVicon.date === null
            ? undefined
            : asBoundedString(rawVicon.date, 100);
        const vUrl =
          rawVicon.url === undefined || rawVicon.url === null
            ? undefined
            : asBoundedString(rawVicon.url, 1000);
        if (date === null || vUrl === null || (vUrl !== undefined && !isSafeHttpUrl(vUrl))) {
          return { ok: false, error: `courses[${cIdx}].vicons[${vIdx}] berisi date atau url tidak valid.` };
        }
        let kind: CourseViconInfo["kind"] = "vicon";
        if (rawVicon.kind !== undefined) {
          if (
            typeof rawVicon.kind !== "string" ||
            !ALLOWED_VICON_KINDS.has(rawVicon.kind as NonNullable<CourseViconInfo["kind"]>)
          ) {
            return { ok: false, error: `courses[${cIdx}].vicons[${vIdx}].kind tidak valid.` };
          }
          kind = rawVicon.kind as NonNullable<CourseViconInfo["kind"]>;
        }
        if (rawVicon.done !== undefined && typeof rawVicon.done !== "boolean") {
          return { ok: false, error: `courses[${cIdx}].vicons[${vIdx}].done harus berupa boolean.` };
        }
        vicons.push({
          id,
          session: sessionNum,
          title,
          date,
          url: vUrl,
          kind,
          done: Boolean(rawVicon.done),
        });
      }
    }

    courses.push({
      classId,
      name,
      classCode,
      semester: courseSemester,
      lecturer,
      url: courseUrl,
      schedule,
      sessions,
      items,
      vicons,
    });
  }

  return {
    ok: true,
    targetUserId,
    snapshot: {
      version,
      updatedAt,
      updatedAtMs,
      semester,
      semesterLabel,
      academicPeriod,
      currentSession,
      availableSessions,
      courses,
    },
  };
}

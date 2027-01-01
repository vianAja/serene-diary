import { getDefaultOwnerEmail, isStagingMode } from "@/lib/app-env";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export class KuliahItemNotFoundError extends Error {
  constructor() {
    super("Item kuliah tidak ditemukan di Supabase.");
    this.name = "KuliahItemNotFoundError";
  }
}
import type {
  CourseItemKind,
  CourseScheduleInfo,
  CourseSessionInfo,
  EdlinkStatusSnapshot,
  PersistedKuliahCourse,
  PersistedKuliahItem,
  PersistedKuliahSnapshot,
  RawEdlinkCourseItem,
} from "@/lib/kuliah-types";
import {
  extractWibDateIso,
  getKindLabel,
  isTaskKind,
  mergeCompletionState,
} from "@/lib/kuliah-view";

const META_PREFIX = "kuliah-meta:";
const COURSE_PREFIX = "kuliah-course:";
const ITEM_PREFIX = "kuliah-item:";
const SCHED_PREFIX = "kuliah-sched:";

type CompatMetaPayload = {
  version: number;
  updatedAt: string;
  updatedAtMs: number;
  semester: number;
  semesterLabel: string;
  academicPeriod: string;
  currentSession: number;
  availableSessions: number[];
};

type CompatCoursePayload = {
  classId: string;
  lecturer: string;
  semester: number;
  url: string;
  schedule?: CourseScheduleInfo;
  sessions?: CourseSessionInfo[];
};

type CompatItemPayload = {
  rawId: string;
  classId: string;
  courseName: string;
  classCode: string;
  lecturer: string;
  kind: CourseItemKind;
  session: number;
  postTitle?: string;
  deadline?: string;
  deadlineIso?: string;
  itemDate?: string | null;
  url: string;
  edlinkDone: boolean;
  manualDone: boolean;
};

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function makeCourseTemplateId(userId: string, classId: string) {
  return `${COURSE_PREFIX}${userId}:${classId}`;
}

function makeItemRowId(userId: string, rawItemId: string) {
  return `${ITEM_PREFIX}${userId}:${rawItemId}`;
}

function makeSchedRowId(userId: string, rawItemId: string) {
  return `${SCHED_PREFIX}${userId}:${rawItemId}`;
}

function normalizeIncomingItems(
  course: EdlinkStatusSnapshot["courses"][number],
): RawEdlinkCourseItem[] {
  const combined: RawEdlinkCourseItem[] = [...(course.items ?? [])];

  if (Array.isArray(course.vicons)) {
    for (const vicon of course.vicons) {
      if (!vicon?.id) continue;
      combined.push({
        id: vicon.id,
        kind: vicon.kind ?? "vicon",
        session: Number(vicon.session ?? 1),
        title: vicon.title,
        deadline: vicon.date ?? "",
        deadlineIso: vicon.date ?? "",
        url: vicon.url ?? course.url,
        done: Boolean(vicon.done),
      });
    }
  }

  return combined;
}

async function hasDedicatedKuliahTables(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  const { error } = await supabase
    .from("kuliah_courses")
    .select("class_id")
    .limit(1);

  return !error;
}

export type KuliahSyncResult = {
  storageMode: "dedicated_tables" | "supabase_compat";
  userId: string;
  coursesSynced: number;
  itemsSynced: number;
  scheduledEventsSynced: number;
  currentSession: number;
  updatedAt: string;
};

/**
 * Idempotent upsert of Edlink / Bot Alya snapshot into live Supabase.
 * Preserves existing manual_done checkmarks:
 *   isCompleted = existing.manualDone || incoming.edlinkDone
 */
export async function syncEdlinkSnapshotToSupabase(
  snapshot: EdlinkStatusSnapshot,
  userId = getDefaultOwnerEmail(),
): Promise<KuliahSyncResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error(
      "Supabase belum dikonfigurasi (SUPABASE_URL & SUPABASE_SECRET_KEY diperlukan).",
    );
  }

  const normalizedUserId = userId.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const dedicated = await hasDedicatedKuliahTables();

  let itemsSynced = 0;
  let scheduledEventsSynced = 0;

  if (dedicated) {
    // 1. Load existing manual_done map so we NEVER reset manual checks on re-sync
    const { data: existingItems } = await supabase
      .from("kuliah_items")
      .select("id, manual_done")
      .eq("user_id", normalizedUserId);

    const manualMap = new Map<string, boolean>(
      (existingItems ?? []).map((row) => [String(row.id), Boolean(row.manual_done)]),
    );

    // 2. Upsert snapshot metadata
    const { error: snapErr } = await supabase.from("kuliah_snapshots").upsert(
      {
        user_id: normalizedUserId,
        version: snapshot.version ?? 1,
        updated_at: snapshot.updatedAt || nowIso,
        updated_at_ms: snapshot.updatedAtMs || Date.now(),
        semester: snapshot.semester ?? 1,
        semester_label: snapshot.semesterLabel || `Semester ${snapshot.semester ?? 1}`,
        academic_period: snapshot.academicPeriod || "",
        current_session: snapshot.currentSession ?? 1,
        available_sessions: snapshot.availableSessions ?? [1],
        synced_at: nowIso,
      },
      { onConflict: "user_id" },
    );
    if (snapErr) {
      throw new Error(`Gagal upsert kuliah_snapshots: ${snapErr.message}`);
    }

    // 3. Upsert courses (PK: class_id)
    const courseRows = (snapshot.courses ?? []).map((course) => ({
      class_id: String(course.classId),
      user_id: normalizedUserId,
      name: course.name,
      class_code: course.classCode || "",
      semester: course.semester ?? snapshot.semester ?? 1,
      lecturer: course.lecturer || "",
      url: course.url || "",
      schedule_day: course.schedule?.day ?? null,
      schedule_time: course.schedule?.time ?? null,
      schedule_raw: course.schedule?.raw ?? null,
      sessions_json: course.sessions ?? [],
      updated_at: nowIso,
    }));

    if (courseRows.length > 0) {
      const { error: courseErr } = await supabase
        .from("kuliah_courses")
        .upsert(courseRows, { onConflict: "class_id" });
      if (courseErr) {
        throw new Error(`Gagal upsert kuliah_courses: ${courseErr.message}`);
      }
    }

    // 4. Upsert items (PK: id), preserving manual_done
    const itemRows: Record<string, unknown>[] = [];
    const schedRows: Record<string, unknown>[] = [];

    for (const course of snapshot.courses ?? []) {
      const incomingItems = normalizeIncomingItems(course);
      for (const item of incomingItems) {
        const merged = mergeCompletionState(
          manualMap.get(item.id) ?? false,
          Boolean(item.done),
        );
        const itemDate = extractWibDateIso({
          deadline: item.deadline,
          deadlineIso: item.deadlineIso,
          itemDate: null,
        });

        itemRows.push({
          id: item.id,
          user_id: normalizedUserId,
          class_id: String(course.classId),
          kind: item.kind,
          session: Number(item.session ?? 1),
          title: item.title,
          post_title: item.postTitle ?? null,
          deadline: item.deadline ?? null,
          deadline_iso: item.deadlineIso ?? null,
          item_date: itemDate,
          url: item.url || course.url || "",
          edlink_done: merged.edlinkDone,
          manual_done: merged.manualDone,
          updated_at: nowIso,
        });

        if (isTaskKind(item.kind) && itemDate) {
          schedRows.push({
            id: makeSchedRowId(normalizedUserId, item.id),
            user_id: normalizedUserId,
            title: `[${getKindLabel(item.kind)}] ${course.name} — ${item.title}`,
            description: `Sesi ${item.session} • ${item.deadline || itemDate}`,
            category: `Kuliah • ${getKindLabel(item.kind)}`,
            task_date: itemDate,
            window: item.deadline || `Sesi ${item.session}`,
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
      }
    }

    if (itemRows.length > 0) {
      const { error: itemErr } = await supabase
        .from("kuliah_items")
        .upsert(itemRows, { onConflict: "id" });
      if (itemErr) {
        throw new Error(`Gagal upsert kuliah_items: ${itemErr.message}`);
      }
      itemsSynced = itemRows.length;
    }

    if (schedRows.length > 0) {
      await supabase
        .from("scheduled_tasks")
        .upsert(schedRows, { onConflict: "id" });
      scheduledEventsSynced = schedRows.length;
    }

    return {
      storageMode: "dedicated_tables",
      userId: normalizedUserId,
      coursesSynced: courseRows.length,
      itemsSynced,
      scheduledEventsSynced,
      currentSession: snapshot.currentSession ?? 1,
      updatedAt: snapshot.updatedAt || nowIso,
    };
  }

  // =========================================================================
  // Supabase Compat Mode (uses existing Supabase tables directly over HTTPS)
  // =========================================================================
  const metaId = `${META_PREFIX}${normalizedUserId}`;
  const courseTemplateIds = (snapshot.courses ?? []).map((course) =>
    makeCourseTemplateId(normalizedUserId, String(course.classId)),
  );

  // 1. Load existing manualDone flags for all existing kuliah items
  const manualMap = new Map<string, boolean>();
  if (courseTemplateIds.length > 0) {
    const { data: existingCompatItems } = await supabase
      .from("template_checklist_items")
      .select("id, description")
      .in("template_id", courseTemplateIds);

    for (const row of existingCompatItems ?? []) {
      const parsed = safeJsonParse<Partial<CompatItemPayload>>(
        String(row.description ?? ""),
        {},
      );
      if (parsed.rawId) {
        manualMap.set(parsed.rawId, Boolean(parsed.manualDone));
      }
    }
  }

  // 2. Upsert metadata template row
  const metaPayload: CompatMetaPayload = {
    version: snapshot.version ?? 1,
    updatedAt: snapshot.updatedAt || nowIso,
    updatedAtMs: snapshot.updatedAtMs || Date.now(),
    semester: snapshot.semester ?? 1,
    semesterLabel: snapshot.semesterLabel || `Semester ${snapshot.semester ?? 1}`,
    academicPeriod: snapshot.academicPeriod || "",
    currentSession: snapshot.currentSession ?? 1,
    availableSessions: snapshot.availableSessions ?? [1],
  };

  const { error: metaErr } = await supabase.from("checklist_templates").upsert(
    {
      id: metaId,
      user_id: normalizedUserId,
      position: 9900,
      name: "Kuliah Edlink Snapshot",
      description: JSON.stringify(metaPayload),
      focus: "kuliah_meta",
      color: "#3f72af",
      short_label: "KUL",
      frequency: "Weekly",
      is_active: false,
      created_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "id" },
  );
  if (metaErr) {
    throw new Error(`Gagal upsert metadata kuliah di Supabase: ${metaErr.message}`);
  }

  // 3. Upsert courses in checklist_templates
  const courseRows = (snapshot.courses ?? []).map((course, idx) => {
    const payload: CompatCoursePayload = {
      classId: String(course.classId),
      lecturer: course.lecturer || "",
      semester: course.semester ?? snapshot.semester ?? 1,
      url: course.url || "",
      schedule: course.schedule,
      sessions: course.sessions,
    };

    return {
      id: makeCourseTemplateId(normalizedUserId, String(course.classId)),
      user_id: normalizedUserId,
      position: 9910 + idx,
      name: course.name,
      description: JSON.stringify(payload),
      focus: "kuliah_course",
      color: "#3f72af",
      short_label: course.classCode || "MK",
      frequency: "Weekly",
      is_active: false,
      created_at: nowIso,
      updated_at: nowIso,
    };
  });

  if (courseRows.length > 0) {
    const { error: courseErr } = await supabase
      .from("checklist_templates")
      .upsert(courseRows, { onConflict: "id" });
    if (courseErr) {
      throw new Error(`Gagal upsert daftar mata kuliah di Supabase: ${courseErr.message}`);
    }
  }

  // 4. Upsert items in template_checklist_items & deadlines in scheduled_tasks
  const itemRows: Record<string, unknown>[] = [];
  const schedRows: Record<string, unknown>[] = [];

  for (const course of snapshot.courses ?? []) {
    const templateId = makeCourseTemplateId(normalizedUserId, String(course.classId));
    const incomingItems = normalizeIncomingItems(course);

    incomingItems.forEach((item, idx) => {
      const merged = mergeCompletionState(
        manualMap.get(item.id) ?? false,
        Boolean(item.done),
      );
      const itemDate = extractWibDateIso({
        deadline: item.deadline,
        deadlineIso: item.deadlineIso,
        itemDate: null,
      });

      const payload: CompatItemPayload = {
        rawId: item.id,
        classId: String(course.classId),
        courseName: course.name,
        classCode: course.classCode || "",
        lecturer: course.lecturer || "",
        kind: item.kind,
        session: Number(item.session ?? 1),
        postTitle: item.postTitle,
        deadline: item.deadline,
        deadlineIso: item.deadlineIso,
        itemDate,
        url: item.url || course.url || "",
        edlinkDone: merged.edlinkDone,
        manualDone: merged.manualDone,
      };

      itemRows.push({
        id: makeItemRowId(normalizedUserId, item.id),
        template_id: templateId,
        label: item.title,
        category: item.kind,
        description: JSON.stringify(payload),
        window: item.deadline || `Sesi ${item.session}`,
        position: idx,
      });

      if (isTaskKind(item.kind) && itemDate) {
        schedRows.push({
          id: makeSchedRowId(normalizedUserId, item.id),
          user_id: normalizedUserId,
          title: `[${getKindLabel(item.kind)}] ${course.name} — ${item.title}`,
          description: `Sesi ${item.session} • ${item.deadline || itemDate}`,
          category: `Kuliah • ${getKindLabel(item.kind)}`,
          task_date: itemDate,
          window: item.deadline || `Sesi ${item.session}`,
          created_at: nowIso,
          updated_at: nowIso,
        });
      }
    });
  }

  // Batch upsert items in chunks of 100
  for (let i = 0; i < itemRows.length; i += 100) {
    const batch = itemRows.slice(i, i + 100);
    const { error: itemErr } = await supabase
      .from("template_checklist_items")
      .upsert(batch, { onConflict: "id" });
    if (itemErr) {
      throw new Error(`Gagal upsert item kuliah di Supabase: ${itemErr.message}`);
    }
  }
  itemsSynced = itemRows.length;

  if (schedRows.length > 0) {
    const { error: schedErr } = await supabase
      .from("scheduled_tasks")
      .upsert(schedRows, { onConflict: "id" });
    if (schedErr) {
      console.error("Warning mirroring kuliah deadlines to scheduled_tasks:", schedErr.message);
    } else {
      scheduledEventsSynced = schedRows.length;
    }
  }

  return {
    storageMode: "supabase_compat",
    userId: normalizedUserId,
    coursesSynced: courseRows.length,
    itemsSynced,
    scheduledEventsSynced,
    currentSession: snapshot.currentSession ?? 1,
    updatedAt: snapshot.updatedAt || nowIso,
  };
}

async function loadKuliahSnapshotForExactUser(
  userId: string,
): Promise<PersistedKuliahSnapshot | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const normalizedUserId = userId.trim().toLowerCase();
  const dedicated = await hasDedicatedKuliahTables();

  if (dedicated) {
    const { data: snapRows } = await supabase
      .from("kuliah_snapshots")
      .select("*")
      .eq("user_id", normalizedUserId)
      .limit(1);

    const { data: courseRows } = await supabase
      .from("kuliah_courses")
      .select("*")
      .eq("user_id", normalizedUserId)
      .order("name", { ascending: true });

    if (!courseRows || courseRows.length === 0) {
      return null;
    }

    const { data: itemRows } = await supabase
      .from("kuliah_items")
      .select("*")
      .eq("user_id", normalizedUserId)
      .order("session", { ascending: true });

    const courseById = new Map<string, PersistedKuliahCourse>();
    for (const row of courseRows) {
      const classId = String(row.class_id);
      const schedule: CourseScheduleInfo | undefined =
        row.schedule_day || row.schedule_time || row.schedule_raw
          ? {
              day: row.schedule_day ? String(row.schedule_day) : undefined,
              time: row.schedule_time ? String(row.schedule_time) : undefined,
              raw: row.schedule_raw ? String(row.schedule_raw) : undefined,
            }
          : undefined;

      courseById.set(classId, {
        classId,
        name: String(row.name),
        classCode: String(row.class_code ?? ""),
        semester: Number(row.semester ?? 1),
        lecturer: String(row.lecturer ?? ""),
        url: String(row.url ?? ""),
        schedule,
        sessions: Array.isArray(row.sessions_json)
          ? (row.sessions_json as CourseSessionInfo[])
          : undefined,
        items: [],
      });
    }

    for (const row of itemRows ?? []) {
      const classId = String(row.class_id);
      const course = courseById.get(classId);
      if (!course) continue;
      const merged = mergeCompletionState(
        Boolean(row.manual_done),
        Boolean(row.edlink_done),
      );
      course.items.push({
        id: String(row.id),
        classId,
        courseName: course.name,
        classCode: course.classCode,
        lecturer: course.lecturer,
        kind: String(row.kind) as CourseItemKind,
        session: Number(row.session ?? 1),
        title: String(row.title),
        postTitle: row.post_title ? String(row.post_title) : undefined,
        deadline: row.deadline ? String(row.deadline) : undefined,
        deadlineIso: row.deadline_iso ? String(row.deadline_iso) : undefined,
        itemDate: row.item_date ? String(row.item_date).slice(0, 10) : null,
        url: String(row.url ?? course.url),
        edlinkDone: merged.edlinkDone,
        manualDone: merged.manualDone,
        isCompleted: merged.isCompleted,
      });
    }

    const snap = snapRows?.[0];
    return {
      userId: normalizedUserId,
      version: Number(snap?.version ?? 1),
      updatedAt: String(snap?.updated_at ?? new Date().toISOString()),
      updatedAtMs: Number(snap?.updated_at_ms ?? Date.now()),
      semester: Number(snap?.semester ?? 1),
      semesterLabel: String(snap?.semester_label ?? "Semester 1"),
      academicPeriod: String(snap?.academic_period ?? ""),
      currentSession: Number(snap?.current_session ?? 1),
      availableSessions: Array.isArray(snap?.available_sessions)
        ? (snap.available_sessions as number[])
        : [1],
      courses: Array.from(courseById.values()),
      storageMode: "dedicated_tables",
    };
  }

  // Compat mode
  const metaId = `${META_PREFIX}${normalizedUserId}`;
  const { data: templates } = await supabase
    .from("checklist_templates")
    .select("*")
    .eq("user_id", normalizedUserId)
    .in("focus", ["kuliah_meta", "kuliah_course"])
    .order("position", { ascending: true });

  const metaRow = (templates ?? []).find((t) => String(t.id) === metaId);
  const courseRows = (templates ?? []).filter(
    (t) => String(t.focus) === "kuliah_course",
  );

  if (courseRows.length === 0) {
    return null;
  }

  const courseTemplateIds = courseRows.map((c) => String(c.id));
  const { data: itemRows } = await supabase
    .from("template_checklist_items")
    .select("*")
    .in("template_id", courseTemplateIds)
    .order("position", { ascending: true });

  const itemsByTemplateId = new Map<string, PersistedKuliahItem[]>();
  for (const row of itemRows ?? []) {
    const tid = String(row.template_id);
    const payload = safeJsonParse<Partial<CompatItemPayload>>(
      String(row.description ?? ""),
      {},
    );
    const merged = mergeCompletionState(
      Boolean(payload.manualDone),
      Boolean(payload.edlinkDone),
    );
    const list = itemsByTemplateId.get(tid) ?? [];
    list.push({
      id: payload.rawId || String(row.id),
      classId: payload.classId || "",
      courseName: payload.courseName || "",
      classCode: payload.classCode || "",
      lecturer: payload.lecturer || "",
      kind: (payload.kind || String(row.category)) as CourseItemKind,
      session: Number(payload.session ?? 1),
      title: String(row.label),
      postTitle: payload.postTitle,
      deadline: payload.deadline,
      deadlineIso: payload.deadlineIso,
      itemDate: payload.itemDate ?? null,
      url: payload.url || "",
      edlinkDone: merged.edlinkDone,
      manualDone: merged.manualDone,
      isCompleted: merged.isCompleted,
    });
    itemsByTemplateId.set(tid, list);
  }

  const courses: PersistedKuliahCourse[] = courseRows.map((row) => {
    const tid = String(row.id);
    const payload = safeJsonParse<Partial<CompatCoursePayload>>(
      String(row.description ?? ""),
      {},
    );
    const items = (itemsByTemplateId.get(tid) ?? []).map((item) => ({
      ...item,
      classId: item.classId || payload.classId || "",
      courseName: item.courseName || String(row.name),
      classCode: item.classCode || String(row.short_label ?? ""),
      lecturer: item.lecturer || payload.lecturer || "",
    }));

    return {
      classId: payload.classId || tid.split(":").pop() || tid,
      name: String(row.name),
      classCode: String(row.short_label ?? ""),
      semester: Number(payload.semester ?? 1),
      lecturer: payload.lecturer || "",
      url: payload.url || "",
      schedule: payload.schedule,
      sessions: payload.sessions,
      items,
    };
  });

  const meta = safeJsonParse<Partial<CompatMetaPayload>>(
    metaRow ? String(metaRow.description ?? "") : "",
    {},
  );

  return {
    userId: normalizedUserId,
    version: Number(meta.version ?? 1),
    updatedAt: meta.updatedAt || String(metaRow?.updated_at ?? new Date().toISOString()),
    updatedAtMs: Number(meta.updatedAtMs ?? Date.now()),
    semester: Number(meta.semester ?? 1),
    semesterLabel: meta.semesterLabel || "Semester 1",
    academicPeriod: meta.academicPeriod || "",
    currentSession: Number(meta.currentSession ?? 1),
    availableSessions: Array.isArray(meta.availableSessions)
      ? meta.availableSessions
      : [1],
    courses,
    storageMode: "supabase_compat",
  };
}

export async function loadKuliahSnapshotFromSupabase(
  userId?: string,
): Promise<PersistedKuliahSnapshot> {
  const ownerEmail = getDefaultOwnerEmail();
  const primaryId = (userId || ownerEmail).trim().toLowerCase();

  const exact = await loadKuliahSnapshotForExactUser(primaryId);
  if (exact) {
    return exact;
  }

  // Fallback to default owner's synced Kuliah data ONLY in staging mode
  if (isStagingMode() && primaryId !== ownerEmail) {
    const ownerSnapshot = await loadKuliahSnapshotForExactUser(ownerEmail);
    if (ownerSnapshot) {
      return ownerSnapshot;
    }
  }

  return {
    userId: primaryId,
    version: 1,
    updatedAt: "",
    updatedAtMs: 0,
    semester: 1,
    semesterLabel: "Semester 1",
    academicPeriod: "",
    currentSession: 1,
    availableSessions: [1],
    courses: [],
    storageMode: "empty",
  };
}

export async function toggleKuliahItemManualDone(
  itemId: string,
  manualDone: boolean,
  userId?: string,
): Promise<{
  itemId: string;
  edlinkDone: boolean;
  manualDone: boolean;
  isCompleted: boolean;
}> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Supabase tidak terkonfigurasi.");
  }

  const normalizedUserId = (userId || "").trim().toLowerCase();
  if (!normalizedUserId) {
    throw new KuliahItemNotFoundError();
  }
  // Strict per-user scoping: never fall back to ownerEmail on mutations (F-09)
  const candidateUsers = [normalizedUserId];

  const dedicated = await hasDedicatedKuliahTables();
  const nowIso = new Date().toISOString();

  if (dedicated) {
    for (const candidate of candidateUsers) {
      const { data: rows } = await supabase
        .from("kuliah_items")
        .select("id, edlink_done")
        .eq("id", itemId)
        .eq("user_id", candidate)
        .limit(1);

      if (rows && rows.length > 0) {
        const edlinkDone = Boolean(rows[0].edlink_done);
        const { error } = await supabase
          .from("kuliah_items")
          .update({
            manual_done: manualDone,
            manual_updated_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", itemId)
          .eq("user_id", candidate);

        if (error) {
          throw new Error(`Gagal update status item kuliah: ${error.message}`);
        }

        const merged = mergeCompletionState(manualDone, edlinkDone);
        return { itemId, ...merged };
      }
    }

    throw new KuliahItemNotFoundError();
  }

  // Compat mode
  for (const candidate of candidateUsers) {
    const compatId = makeItemRowId(candidate, itemId);
    const { data: rows } = await supabase
      .from("template_checklist_items")
      .select("id, description")
      .eq("id", compatId)
      .limit(1);

    if (rows && rows.length > 0) {
      const payload = safeJsonParse<CompatItemPayload>(
        String(rows[0].description ?? ""),
        {
          rawId: itemId,
          classId: "",
          courseName: "",
          classCode: "",
          lecturer: "",
          kind: "assignment",
          session: 1,
          url: "",
          edlinkDone: false,
          manualDone: false,
        },
      );

      payload.manualDone = manualDone;

      const { error } = await supabase
        .from("template_checklist_items")
        .update({
          description: JSON.stringify(payload),
        })
        .eq("id", compatId);

      if (error) {
        throw new Error(`Gagal update item kuliah di Supabase: ${error.message}`);
      }

      const merged = mergeCompletionState(manualDone, payload.edlinkDone);
      return { itemId, ...merged };
    }
  }

  throw new KuliahItemNotFoundError();
}

import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const checklistTemplates = pgTable("checklist_templates", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  position: integer("position").notNull().default(0),
  name: text("name").notNull(),
  description: text("description").notNull(),
  focus: text("focus").notNull(),
  color: text("color").notNull(),
  shortLabel: text("short_label").notNull(),
  frequency: text("frequency").notNull(),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const allowedUsers = pgTable("allowed_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const templateChecklistItems = pgTable("template_checklist_items", {
  id: text("id").primaryKey(),
  templateId: text("template_id")
    .notNull()
    .references(() => checklistTemplates.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  window: text("window").notNull(),
  recurrence: text("recurrence").notNull().default("daily"),
  position: integer("position").notNull(),
});

export const dailyChecklists = pgTable("daily_checklists", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  templateId: text("template_id").references(() => checklistTemplates.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  checklistDate: date("checklist_date").notNull(),
  progress: integer("progress").notNull().default(0),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const checklistEntries = pgTable("checklist_entries", {
  id: text("id").primaryKey(),
  checklistId: text("checklist_id")
    .notNull()
    .references(() => dailyChecklists.id, { onDelete: "cascade" }),
  templateItemId: text("template_item_id").references(
    () => templateChecklistItems.id,
    { onDelete: "set null" },
  ),
  label: text("label").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  window: text("window").notNull(),
  recurrence: text("recurrence").notNull().default("daily"),
  completed: boolean("completed").notNull().default(false),
  position: integer("position").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const scheduledTasks = pgTable("scheduled_tasks", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull().default("Scheduled"),
  taskDate: date("task_date").notNull(),
  window: text("window").notNull().default("Scheduled"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notes = pgTable("notes", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  authorEmail: text("author_email").notNull(),
  authorName: text("author_name"),
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  category: text("category").notNull().default("General"),
  visibility: text("visibility").notNull().default("private"), // 'public' | 'authenticated' | 'private'
  shareToken: text("share_token").unique(),
  shareEnabled: boolean("share_enabled").notNull().default(false),
  isPinned: boolean("is_pinned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kuliahSnapshots = pgTable("kuliah_snapshots", {
  userId: text("user_id").primaryKey(),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAtMs: bigint("updated_at_ms", { mode: "number" }).notNull().default(0),
  semester: integer("semester").notNull().default(1),
  semesterLabel: text("semester_label").notNull().default("Semester 1"),
  academicPeriod: text("academic_period").notNull().default(""),
  currentSession: integer("current_session").notNull().default(1),
  availableSessions: integer("available_sessions").array().notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kuliahCourses = pgTable("kuliah_courses", {
  classId: text("class_id").primaryKey(),
  userId: text("user_id").notNull().default("najwanoctavian@gmail.com"),
  name: text("name").notNull(),
  classCode: text("class_code").notNull().default(""),
  semester: integer("semester").notNull().default(1),
  lecturer: text("lecturer").notNull().default(""),
  url: text("url").notNull().default(""),
  scheduleDay: text("schedule_day"),
  scheduleTime: text("schedule_time"),
  scheduleRaw: text("schedule_raw"),
  sessionsJson: jsonb("sessions_json").notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kuliahItems = pgTable("kuliah_items", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().default("najwanoctavian@gmail.com"),
  classId: text("class_id")
    .notNull()
    .references(() => kuliahCourses.classId, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  session: integer("session").notNull().default(1),
  title: text("title").notNull(),
  postTitle: text("post_title"),
  deadline: text("deadline"),
  deadlineIso: text("deadline_iso"),
  itemDate: date("item_date"),
  url: text("url").notNull().default(""),
  edlinkDone: boolean("edlink_done").notNull().default(false),
  manualDone: boolean("manual_done").notNull().default(false),
  manualUpdatedAt: timestamp("manual_updated_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userProfiles = pgTable("user_profiles", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  fullName: text("full_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

-- Idempotent Supabase migration for Serene Diary
-- Covers core tables, Kuliah Edlink sync tables (Bot Alya contract), and staging username profiles.
-- Safe to run repeatedly on an existing database without destroying existing data.

CREATE TABLE IF NOT EXISTS public.allowed_users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.checklist_templates (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  name text NOT NULL,
  description text NOT NULL,
  focus text NOT NULL,
  color text NOT NULL,
  short_label text NOT NULL,
  frequency text NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.template_checklist_items (
  id text PRIMARY KEY,
  template_id text NOT NULL REFERENCES public.checklist_templates(id) ON DELETE CASCADE,
  label text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  "window" text NOT NULL,
  position integer NOT NULL
);

CREATE TABLE IF NOT EXISTS public.daily_checklists (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  template_id text REFERENCES public.checklist_templates(id) ON DELETE SET NULL,
  title text NOT NULL,
  checklist_date date NOT NULL,
  progress integer NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.checklist_entries (
  id text PRIMARY KEY,
  checklist_id text NOT NULL REFERENCES public.daily_checklists(id) ON DELETE CASCADE,
  template_item_id text REFERENCES public.template_checklist_items(id) ON DELETE SET NULL,
  label text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  "window" text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  completed_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.scheduled_tasks (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL DEFAULT 'Scheduled',
  task_date date NOT NULL,
  "window" text NOT NULL DEFAULT 'Scheduled',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notes (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  author_email text NOT NULL,
  author_name text,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'General',
  visibility text NOT NULL DEFAULT 'private',
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- ============================================================================
-- Kuliah / Bot Alya Edlink Sync Tables (PostgREST upsert-friendly)
-- Primary keys match stable Edlink IDs:
--   kuliah_snapshots: user_id
--   kuliah_courses:   class_id   (PostgREST ?on_conflict=class_id)
--   kuliah_items:     id         (PostgREST ?on_conflict=id)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.kuliah_snapshots (
  user_id text PRIMARY KEY,
  version integer NOT NULL DEFAULT 1,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at_ms bigint NOT NULL DEFAULT 0,
  semester integer NOT NULL DEFAULT 1,
  semester_label text NOT NULL DEFAULT 'Semester 1',
  academic_period text NOT NULL DEFAULT '',
  current_session integer NOT NULL DEFAULT 1,
  available_sessions integer[] NOT NULL DEFAULT ARRAY[1],
  synced_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.kuliah_courses (
  class_id text PRIMARY KEY,
  user_id text NOT NULL DEFAULT 'najwanoctavian@gmail.com',
  name text NOT NULL,
  class_code text NOT NULL DEFAULT '',
  semester integer NOT NULL DEFAULT 1,
  lecturer text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  schedule_day text,
  schedule_time text,
  schedule_raw text,
  sessions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kuliah_courses_user_id
  ON public.kuliah_courses(user_id);

CREATE TABLE IF NOT EXISTS public.kuliah_items (
  id text PRIMARY KEY,
  user_id text NOT NULL DEFAULT 'najwanoctavian@gmail.com',
  class_id text NOT NULL REFERENCES public.kuliah_courses(class_id) ON DELETE CASCADE,
  kind text NOT NULL, -- 'material' | 'assignment' | 'uts' | 'uas' | 'vicon' | 'quiz' | 'cbt'
  session integer NOT NULL DEFAULT 1,
  title text NOT NULL,
  post_title text,
  deadline text,
  deadline_iso text,
  item_date date,
  url text NOT NULL DEFAULT '',
  edlink_done boolean NOT NULL DEFAULT false,
  manual_done boolean NOT NULL DEFAULT false,
  is_completed boolean GENERATED ALWAYS AS (manual_done OR edlink_done) STORED,
  manual_updated_at timestamp with time zone,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kuliah_items_user_class
  ON public.kuliah_items(user_id, class_id);

CREATE INDEX IF NOT EXISTS idx_kuliah_items_item_date
  ON public.kuliah_items(user_id, item_date);

-- Optional username mapping table for staging username+password login
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  username text NOT NULL UNIQUE,
  full_name text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- ============================================================================
-- Row Level Security (RLS) Hardening
-- All Next.js Route Handlers access Supabase server-side using SUPABASE_SECRET_KEY
-- (service role), which bypasses RLS. Enabling RLS with no anon/authenticated
-- policies blocks unauthorized direct PostgREST access via SUPABASE_PUBLISHABLE_KEY.
-- ============================================================================
ALTER TABLE public.allowed_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kuliah_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kuliah_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kuliah_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

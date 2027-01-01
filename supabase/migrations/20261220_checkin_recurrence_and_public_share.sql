-- Idempotent Supabase migration for Serene Diary (Staging)
-- Adds:
--   1. Check-in recurrence rules (`daily`, `weekly_monday_reset`, `friday_only`) on template_checklist_items & checklist_entries
--   2. Cryptographic public share tokens (`share_token`, `share_enabled`) on notes
-- Non-destructive: preserves all existing checklist history and notes.

ALTER TABLE public.template_checklist_items
  ADD COLUMN IF NOT EXISTS recurrence text NOT NULL DEFAULT 'daily';

ALTER TABLE public.checklist_entries
  ADD COLUMN IF NOT EXISTS recurrence text NOT NULL DEFAULT 'daily';

ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS share_token text;

ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS share_enabled boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_share_token_unique
  ON public.notes (share_token)
  WHERE share_token IS NOT NULL;

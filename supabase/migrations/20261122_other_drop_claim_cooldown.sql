-- Run this entire file once in the SQL Editor of the Supabase project used by the bot.
-- The bot needs this timestamp to keep public-drop claims separate from /drop creation.
BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_other_drop_claim timestamptz;

COMMIT;

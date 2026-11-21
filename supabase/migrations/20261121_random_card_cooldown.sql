-- Run this entire file once in the SQL Editor of the Supabase project used by the bot.
-- The /randomcard command will not work until this nullable cooldown column exists.
BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_random_card timestamptz;

COMMIT;

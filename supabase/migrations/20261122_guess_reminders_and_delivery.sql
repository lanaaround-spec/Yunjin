-- Run this entire file once in the SQL Editor of the Supabase project used by the bot.
-- It adds Guess reminder tracking and each user's reminder delivery preference.
BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS remind_guess boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_guess_remind timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_mode text NOT NULL DEFAULT 'dm',
  ADD COLUMN IF NOT EXISTS reminder_channel_id text;

COMMIT;

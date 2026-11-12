-- Run once in the Supabase SQL Editor to store card rarity as an integer.
-- Any existing rarity values must be numeric strings from 1 through 5.
BEGIN;

ALTER TABLE public.cards
  ALTER COLUMN rarity TYPE integer
  USING rarity::integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'cards_rarity_1_to_5_check'
      AND conrelid = 'public.cards'::regclass
  ) THEN
    ALTER TABLE public.cards
      ADD CONSTRAINT cards_rarity_1_to_5_check
      CHECK (rarity BETWEEN 1 AND 5);
  END IF;
END
$$;

COMMIT;

-- The app calls the five-argument start_draft (20261221100000_start_draft_one_step); nothing calls this one.
drop function if exists public.start_draft(uuid, jsonb, jsonb);

# Database rules

- Every change is a new file in `migrations/`. Never edit one that's already on `main`: it's live.
- Never run migrations against production. Pushing to `main` applies them.
- The site and the migration go live separately, so new code must work for a moment without the new column or table
  (e.g. select `*` rather than naming a new column in a board query).
- New tables need row-level security. Helper functions the rules call are written in `plpgsql`, not `sql` (`sql` ones are planned again for
  every row they check). On tables with many rows, ask once per query: `season_id in (select visible_seasons())`.
- Changed a privacy rule or a helper it calls? Run `supabase/test/fast_rules.test.sql` (the command is at its top).
- A table whose changes should show on draft boards goes in the `board_changed` trigger. Don't stream tables to
  Realtime (`postgres_changes`). See [PERFORMANCE.md](../PERFORMANCE.md).
- Changing `record_picks`, `undo_pick`, `start_draft` or `lock_board`? Run the pick-saving check
  (`.claude/skills/pick-saving/SKILL.md`).

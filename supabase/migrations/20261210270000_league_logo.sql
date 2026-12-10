-- League logo (stored in the public player-photos bucket under <league id>/logo-*.png).
-- Shown washed out behind the draft board.
alter table leagues add column logo_path text;

-- The team that won the season (one per season), set by an admin once the draft is
-- locked, including archived and imported seasons. Shown with a crown on the board
-- and in player histories.
alter table seasons add column champion_team_id uuid references teams on delete set null;

-- The official mock draft can be someone's own mock (personal_mocks), promoted by an admin: the
-- board shows that mock, live. Without one, the old official row in mock_drafts (team_id null) is used.
alter table seasons add column official_mock_id uuid references personal_mocks on delete set null;
-- Trusted mocks count fully toward xRank (invited people's otherwise count half)
alter table personal_mocks add column trusted boolean not null default false;

-- Seasons whose official mock was made through a guest link: it becomes that person's own mock
-- (same link code, so their old link opens it) and is pointed to as the official one.
with moved as (
  insert into personal_mocks (season_id, token, kind, name, email, phone, team_order, picks, updated_at, created_at)
  select m.season_id, l.token, 'guest', coalesce(nullif(l.name, ''), l.email, 'Guest'), l.email, l.phone,
         m.team_order, m.picks, m.updated_at, l.created_at
  from mock_drafts m
  join mock_draft_links l on l.season_id = m.season_id
  where m.team_id is null
    and not exists (select 1 from personal_mocks p where p.token = l.token)
  returning id, season_id
)
update seasons s set official_mock_id = moved.id from moved where s.id = moved.season_id;

-- Those seasons no longer need the old official row or the guest link
delete from mock_drafts m using seasons s where m.season_id = s.id and m.team_id is null and s.official_mock_id is not null;
delete from mock_draft_links l using seasons s where l.season_id = s.id and s.official_mock_id is not null;

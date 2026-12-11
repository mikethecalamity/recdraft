-- A player paired with other players who becomes a captain (or joins a captain's deal)
-- brings their package deals along as captain deals; their rounds are picked afterwards.
alter table package_deals alter column round drop not null;

-- Admins can rearrange the board while the draft is running too.
create or replace function rearrange_picks(p_season uuid, p_picks jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status season_status;
  v_total int;
  v_historical boolean;
  v_was_locked boolean;
begin
  select status, team_count * rounds, is_historical into v_status, v_total, v_historical from seasons where id = p_season for update;
  if v_historical then
    raise exception 'Imported seasons can''t be rearranged here' using errcode = 'P0001';
  end if;
  if v_status not in ('drafting', 'complete', 'locked') then
    raise exception 'Only a started draft can be rearranged' using errcode = 'P0001';
  end if;
  if (select pending_deal from seasons where id = p_season) is not null then
    raise exception 'Place the package deal first' using errcode = 'P0001';
  end if;
  v_was_locked := v_status = 'locked';
  if v_was_locked then
    delete from draft_history where season_id = p_season;
    perform delete_captain_links(p_season);
  end if;

  delete from picks where season_id = p_season and not is_locked;
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, is_locked)
  select p_season, (x ->> 'team_id')::uuid, (x ->> 'team_id')::uuid, (x ->> 'round')::int, (x ->> 'overall')::int,
         (x ->> 'player_id')::uuid, false
  from jsonb_array_elements(p_picks) x;

  if (select count(*) from picks where season_id = p_season) >= v_total then
    update seasons set status = 'complete' where id = p_season;
    -- It was locked: lock it again, which rewrites draft history
    if v_was_locked then
      perform lock_season(p_season);
    end if;
  else
    -- Empty spots: back to drafting (and unlocked)
    update seasons set status = 'drafting' where id = p_season;
  end if;
end;
$$;

-- Approving a trade swaps the players' spots on the board: with more than one player
-- a side, the earliest pick given goes to the other team's earliest pick traded, and so on.
create or replace function approve_trade(p_trade uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_trade trades%rowtype;
  v_status season_status;
  v_players int;
  v_pairs int;
begin
  select * into v_trade from trades where id = p_trade for update;
  if v_trade.id is null then raise exception 'Trade not found' using errcode = 'P0001'; end if;
  select status into v_status from seasons where id = v_trade.season_id for update;
  if v_status is distinct from 'complete' then
    raise exception 'Trades can only happen after the draft is done and before it''s locked' using errcode = 'P0001';
  end if;
  if v_trade.status <> 'accepted' then
    raise exception 'Only an accepted trade can be approved' using errcode = 'P0001';
  end if;

  select count(*) into v_players from trade_players where trade_id = p_trade;

  drop table if exists _trade_pairs;
  create temp table _trade_pairs on commit drop as
  with sides as (
    select p.id, tp.from_team_id = v_trade.from_team_id as giving,
           row_number() over (partition by tp.from_team_id order by p.overall) as n
    from trade_players tp
    join picks p on p.season_id = v_trade.season_id and p.player_id = tp.player_id
    where tp.trade_id = p_trade and p.current_team_id = tp.from_team_id and not p.is_locked
  )
  select a.id as a_id, b.id as b_id from sides a join sides b on b.n = a.n and not b.giving where a.giving;

  select count(*) into v_pairs from _trade_pairs;
  if v_pairs * 2 <> v_players then
    raise exception 'Someone in this trade has already moved. Ask the captains to propose it again' using errcode = 'P0001';
  end if;

  -- Swap: each spot keeps its team, round and pick number and gets the other player
  drop table if exists _trade_moves;
  create temp table _trade_moves on commit drop as
  select pa.season_id, pa.team_id, pa.round, pa.overall, pb.player_id, pa.made_by, pa.made_at
  from _trade_pairs x join picks pa on pa.id = x.a_id join picks pb on pb.id = x.b_id
  union all
  select pb.season_id, pb.team_id, pb.round, pb.overall, pa.player_id, pb.made_by, pb.made_at
  from _trade_pairs x join picks pa on pa.id = x.a_id join picks pb on pb.id = x.b_id;

  delete from picks where id in (select a_id from _trade_pairs union select b_id from _trade_pairs);
  insert into picks (season_id, team_id, current_team_id, round, overall, player_id, made_by, made_at)
  select season_id, team_id, team_id, round, overall, player_id, made_by, made_at from _trade_moves;

  update trades set status = 'approved' where id = p_trade;
  -- Other open trades with any of these players can't happen anymore
  update trades set status = 'cancelled'
  where season_id = v_trade.season_id and id <> p_trade and status in ('proposed', 'accepted')
    and exists (select 1 from trade_players a join trade_players b on b.player_id = a.player_id
                where a.trade_id = trades.id and b.trade_id = p_trade);
end;
$$;

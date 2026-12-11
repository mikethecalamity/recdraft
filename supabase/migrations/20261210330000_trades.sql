-- Trades: captain proposes N-for-N, the other captain accepts, a league admin approves.
-- Approving moves the players (picks.current_team_id); the draft board keeps who
-- picked whom.

-- Approve an accepted trade: move the players and close other open trades that involve them.
create function approve_trade(p_trade uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_trade trades%rowtype;
  v_status season_status;
  v_players int;
  v_moved int;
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
  -- Each player moves from their side to the other side, if they're still there
  update picks p set current_team_id = case when tp.from_team_id = v_trade.from_team_id then v_trade.to_team_id else v_trade.from_team_id end
  from trade_players tp
  where tp.trade_id = p_trade and p.season_id = v_trade.season_id and p.player_id = tp.player_id
    and p.current_team_id = tp.from_team_id and not p.is_locked;
  get diagnostics v_moved = row_count;
  if v_moved <> v_players then
    raise exception 'Someone in this trade has already moved. Ask the captains to propose it again' using errcode = 'P0001';
  end if;

  update trades set status = 'approved' where id = p_trade;
  -- Other open trades with any of these players can't happen anymore
  update trades set status = 'cancelled'
  where season_id = v_trade.season_id and id <> p_trade and status in ('proposed', 'accepted')
    and exists (select 1 from trade_players a join trade_players b on b.player_id = a.player_id
                where a.trade_id = trades.id and b.trade_id = p_trade);
end;
$$;
revoke all on function approve_trade(uuid) from public, anon, authenticated;
grant execute on function approve_trade(uuid) to service_role;

-- Open trades close when the draft is no longer "done" (locked, reopened, cancelled)
create function seasons_close_trades() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'complete' and new.status <> 'complete' then
    update trades set status = 'cancelled' where season_id = new.id and status in ('proposed', 'accepted');
  end if;
  return new;
end;
$$;
create trigger seasons_close_trades after update of status on seasons for each row execute function seasons_close_trades();

-- Live updates for the people who can see trades (captains and admins)
alter publication supabase_realtime add table trades;

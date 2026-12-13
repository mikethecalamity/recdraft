-- Who has to OK a trade: 'captain' (it goes through when the other captain accepts)
-- or 'captain_admin' (a league admin approves it after that). League default, copied
-- into new seasons; each season can change its own.
alter table leagues add column trade_approval text not null default 'captain_admin'
  check (trade_approval in ('captain', 'captain_admin'));
alter table seasons add column trade_approval text not null default 'captain_admin'
  check (trade_approval in ('captain', 'captain_admin'));

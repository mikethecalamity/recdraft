-- Which contact info captains see (League settings → Contact info): phone, email, or both. New leagues: both.
-- Leagues that already exist keep what they've had in practice: phone only.
alter table leagues add column if not exists captains_see_contact text not null default 'both'
  check (captains_see_contact in ('phone', 'email', 'both'));
update leagues set captains_see_contact = 'phone';

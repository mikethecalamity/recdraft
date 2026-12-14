-- Each team's header color on the printed rosters (picked on the Captains page; used nowhere else).
alter table teams add column color text;
-- Existing teams keep the colors they already print with: the palette, in draft order
with palette(hex, i) as (
  select * from unnest(array['#E3B98F','#B9E0E2','#F7DF9E','#C8D9B0','#EDB6B8','#C9C0F5','#F7B892','#A8DEC6',
                             '#DCC7C2','#B5D5F2','#F0D48A','#C5D69B','#F9CE8C','#B8CFC9','#DECBE8','#FFC2C2']) with ordinality as p(hex, i)
), ordered as (
  select id, row_number() over (partition by season_id order by draft_slot nulls last, name) as n from teams
)
update teams t set color = p.hex
from ordered o join palette p on p.i = ((o.n - 1) % 16) + 1
where t.id = o.id;

-- Contact info: league admins only through the public API. Captains see contacts
-- through the app, which reads them with the server key and applies the league's
-- rules (after lock, phone/email, own team only).
drop policy "admin or captain read" on player_contacts;
create policy "admin read" on player_contacts for select
  using (is_league_admin((select league_id from players p where p.id = player_id)));

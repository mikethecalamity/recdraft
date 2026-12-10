-- Player photos. The bucket is public so the draft board can show photos without
-- logging in. Uploads happen only through one-time signed upload URLs that the
-- server issues after checking the user admins the player's league, so no
-- storage write policies are needed (and none are granted).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos', 'player-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

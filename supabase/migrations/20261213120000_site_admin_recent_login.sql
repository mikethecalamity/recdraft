-- Invited site admins pass the database's site admin checks only within 24 hours of
-- logging in (their own leagues keep working); the founder always does
create or replace function is_site_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from site_admins
    where email = lower(auth.jwt() ->> 'email')
      and (
        from_settings
        or (phone is not null
            and (select u.last_sign_in_at from auth.users u where u.id = auth.uid()) > now() - interval '24 hours')
      )
  );
$$;

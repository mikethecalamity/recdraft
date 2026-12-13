-- Invited site admins give a phone number when they first open Site admin
-- (the founder, in the SITE_ADMIN_EMAILS setting, doesn't need to)
alter table site_admins add column phone text;

-- Invited site admins pass the database's checks only after setup (phone given); the founder always does
create or replace function is_site_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from site_admins
    where email = lower(auth.jwt() ->> 'email') and (from_settings or phone is not null)
  );
$$;

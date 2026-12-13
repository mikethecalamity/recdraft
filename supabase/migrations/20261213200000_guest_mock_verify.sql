-- Guests starting a mock from the board confirm their email first. Mocks made any other way
-- (invites, admins' own) count as verified from the start (the default).
alter table personal_mocks add column verified_at timestamptz default now();
alter table personal_mocks add column verify_code text unique;
alter table personal_mocks add column verify_sent_at timestamptz;
-- The waiting page checks this to know when they've confirmed (never the editable link itself)
alter table personal_mocks add column wait_key text unique;

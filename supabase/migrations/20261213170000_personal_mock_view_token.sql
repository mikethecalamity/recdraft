-- A separate read-only link for someone's own mock draft (/v/<token>), so sharing it never
-- shares the editable one. Made the first time an admin taps Share.
alter table personal_mocks add column view_token text unique;

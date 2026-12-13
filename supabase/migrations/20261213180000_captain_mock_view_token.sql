-- Captains can share a read-only link to their own mock draft too (/v/<token>)
alter table mock_drafts add column view_token text unique;
-- Guests who start a mock from the public board have no admin who made them
-- (personal_mocks.created_by is already nullable)

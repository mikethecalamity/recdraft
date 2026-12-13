-- Whoever created the league confirmed that people it texts through RecDraft agreed to it
alter table leagues add column sms_consent_at timestamptz, add column sms_consent_by text;

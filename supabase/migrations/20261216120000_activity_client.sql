-- Activity: more about the device (browser hints such as the phone model and OS version, and screen size)
alter table activity_log add column if not exists client jsonb;

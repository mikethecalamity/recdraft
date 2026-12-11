-- Site admins can delete accounts: picks keep their history, just not who made them.
alter table picks drop constraint picks_made_by_fkey;
alter table picks add constraint picks_made_by_fkey foreign key (made_by) references auth.users on delete set null;

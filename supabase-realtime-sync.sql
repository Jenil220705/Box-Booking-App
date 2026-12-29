-- SixYard v5 — enable instant Supabase Realtime sync for every app table.
-- Run this once in Supabase → SQL Editor. Safe to run multiple times.
-- (The app also refreshes all data every 15 seconds and when it regains
--  focus, so changes still sync without this — but running this makes
--  bookings, recurring, expenses, notifications and settings arrive instantly
--  on every device.)

do $$
declare
  t text;
begin
  foreach t in array array[
    'bookings', 'customers', 'boxes', 'expenses',
    'recurring_groups', 'notifications', 'app_settings'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then
      -- already part of the publication, or table does not exist
      null;
    end;
  end loop;
end $$;

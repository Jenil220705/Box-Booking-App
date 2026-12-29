-- SixYard Admin v5 - database updates
-- Run this once in Supabase Dashboard -> SQL Editor.
-- Safe to run more than once (also included the v4 schema updates).

-- 1) Quick Add buttons: which durations (1-4 hrs) appear in the New Booking
--    and Recurring modals. Without this column the app saves the choice on
--    each device (localStorage) instead of syncing it across phones.
alter table public.app_settings
  add column if not exists quick_add_hours text default '1,2,3,4';

-- 1b) Paid / Unpaid on bookings (Instant Fast Booking + Edit Booking).
--     Instant Fast Booking and Today's Slots do NOT add a new table or a new
--     booking type: an instant booking is a normal row in this same
--     public.bookings table with status = 'confirmed'.
--     Existing bookings become Unpaid (false) until edited to Paid.
alter table public.bookings
  add column if not exists paid boolean not null default false;

comment on column public.bookings.paid is
  'true = payment collected (Paid), false = payment pending (Unpaid). Used by Instant Fast Booking, Edit Booking and the Bookings list.';

-- 2) Overnight bookings (e.g. 10:00 PM -> 1:00 AM next day)
--    The old rule built int4range(start, end) on the SAME booking_date, which
--    rejects overnight slots ("range lower bound must be less than or equal to
--    range upper bound") and cannot catch overlaps into the next morning.
--    The replacement uses absolute minutes (date * 1440 + time) and adds one
--    day (1440 min) when end_time < start_time, while keeping the same
--    double-booking protection for every box.
begin;

alter table public.bookings
  drop constraint if exists no_overlapping_bookings;

alter table public.bookings
  add constraint no_overlapping_bookings
  exclude using gist (
    box_id with =,
    int4range(
      (booking_date - date '2000-01-01') * 1440
        + (split_part(start_time, ':', 1)::int * 60 + split_part(start_time, ':', 2)::int),
      (booking_date - date '2000-01-01') * 1440
        + (split_part(end_time, ':', 1)::int * 60 + split_part(end_time, ':', 2)::int)
        + case when
              (split_part(end_time, ':', 1)::int * 60 + split_part(end_time, ':', 2)::int)
              < (split_part(start_time, ':', 1)::int * 60 + split_part(start_time, ':', 2)::int)
            then 1440 else 0 end,
      '[)'
    ) with &&
  )
  where (status <> 'cancelled');

commit;

-- Verify the new constraint:
--   select conname, pg_get_constraintdef(oid) as definition
--   from pg_constraint
--   where conrelid = 'public.bookings'::regclass
--     and conname = 'no_overlapping_bookings';
-- The definition should mention "* 1440", "case when" and "1440"
-- (no more "booking_date WITH =").
--
-- Verify the Paid/Unpaid column:
--   select column_name, data_type, column_default, is_nullable
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'bookings' and column_name = 'paid';
-- Expected: paid | boolean | false | NO

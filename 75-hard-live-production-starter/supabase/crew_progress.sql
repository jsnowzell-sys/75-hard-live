-- Group-visible daily summaries. Private notes and photo paths remain in daily_logs.
-- This migration is safe to run repeatedly.
alter table public.group_checkins
  add column if not exists shared_water_oz integer not null default 0 check (shared_water_oz >= 0),
  add column if not exists shared_workout1_done boolean not null default false,
  add column if not exists shared_workout2_done boolean not null default false,
  add column if not exists shared_reading_done boolean not null default false,
  add column if not exists shared_diet_done boolean not null default false,
  add column if not exists shared_progress_photo_done boolean not null default false;

-- Backfill only completion flags and water volume for existing group check-ins.
-- No book titles, food notes, or photo paths are copied or exposed.
update public.group_checkins as gc
set shared_water_oz = dl.water_oz,
    shared_workout1_done = (dl.workout1_minutes >= 45 and dl.workout1_outdoor),
    shared_workout2_done = (dl.workout2_minutes >= 45),
    shared_reading_done = (dl.reading_pages >= 10),
    shared_diet_done = dl.diet_completed,
    shared_progress_photo_done = (dl.progress_photo_path is not null)
from public.daily_logs as dl
where dl.user_id = gc.user_id
  and dl.log_date = gc.log_date;

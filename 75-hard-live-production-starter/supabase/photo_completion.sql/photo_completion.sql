-- Store the daily photo standard as a checkbox instead of requiring an upload.
-- Preserve completed days from the previous upload based standard.
alter table public.daily_logs
  add column if not exists progress_photo_done boolean not null default false;

update public.daily_logs
set progress_photo_done = true
where progress_photo_path is not null
  and progress_photo_done = false;

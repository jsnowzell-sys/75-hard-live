alter table public.daily_logs
  add column if not exists challenge_program text not null default 'hard'
  check (challenge_program in ('hard', 'soft'));

alter table public.group_checkins
  add column if not exists challenge_program text not null default 'hard'
  check (challenge_program in ('hard', 'soft'));

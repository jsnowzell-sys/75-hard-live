-- Enable the in-app restart action on an existing Supabase project.
grant delete on public.daily_logs to authenticated;
grant delete on public.group_checkins to authenticated;

create or replace function public.reset_own_challenge_progress(p_start_date date)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.';
  end if;
  if p_start_date is null then
    raise exception 'A restart date is required.';
  end if;

  delete from public.group_checkins where user_id = auth.uid();
  delete from public.daily_logs where user_id = auth.uid();
  update public.group_members set start_date = p_start_date where user_id = auth.uid();
end;
$$;
revoke all on function public.reset_own_challenge_progress(date) from public;
grant execute on function public.reset_own_challenge_progress(date) to authenticated;

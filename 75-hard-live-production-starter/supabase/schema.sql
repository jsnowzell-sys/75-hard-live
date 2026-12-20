-- 75.HARD production starter schema
-- Run this entire file in Supabase SQL Editor.
-- Private details/photos are owner-only. Group members see only daily_checkins.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Member',
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  start_date date not null default current_date,
  joined_at timestamptz not null default now(),
  primary key (group_id,user_id)
);

create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  water_oz integer not null default 0 check (water_oz >= 0),
  workout1_minutes integer not null default 0 check (workout1_minutes >= 0),
  workout1_type text not null default 'Outdoor walk',
  workout1_outdoor boolean not null default true,
  workout2_minutes integer not null default 0 check (workout2_minutes >= 0),
  workout2_type text not null default 'Strength training',
  reading_pages integer not null default 0 check (reading_pages >= 0),
  reading_book text not null default '',
  diet_completed boolean not null default false,
  food_notes text not null default '',
  progress_photo_path text,
  food_photo_paths text[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique(user_id,log_date)
);

create table if not exists public.group_checkins (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  completed boolean not null default false,
  tasks_done integer not null default 0 check (tasks_done between 0 and 6),
  day_number integer not null default 1 check (day_number between 1 and 75),
  updated_at timestamptz not null default now(),
  unique(group_id,user_id,log_date),
  foreign key (group_id,user_id) references public.group_members(group_id,user_id) on delete cascade
);

create index if not exists daily_logs_user_date_idx on public.daily_logs(user_id,log_date desc);
create index if not exists group_checkins_group_date_idx on public.group_checkins(group_id,log_date desc);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.daily_logs enable row level security;
alter table public.group_checkins enable row level security;

-- SECURITY DEFINER helpers avoid recursive RLS checks when policies inspect memberships.
create or replace function public.is_group_member(target_group uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.group_members gm where gm.group_id=target_group and gm.user_id=auth.uid()); $$;

create or replace function public.shares_group_with(target_user uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(
  select 1 from public.group_members mine
  join public.group_members theirs on theirs.group_id=mine.group_id
  where mine.user_id=auth.uid() and theirs.user_id=target_user
); $$;

create or replace function public.is_group_owner(target_group uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.groups g where g.id=target_group and g.owner_id=auth.uid()); $$;

revoke all on function public.is_group_member(uuid) from public;
revoke all on function public.shares_group_with(uuid) from public;
revoke all on function public.is_group_owner(uuid) from public;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.shares_group_with(uuid) to authenticated;
grant execute on function public.is_group_owner(uuid) to authenticated;

drop policy if exists "Profiles visible to group members" on public.profiles;
create policy "Profiles visible to group members" on public.profiles for select to authenticated
using (id = auth.uid() or public.shares_group_with(id));
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "Users update their profile" on public.profiles;
create policy "Users update their profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "Members can view their groups" on public.groups;
create policy "Members can view their groups" on public.groups for select to authenticated
using (public.is_group_member(id));
drop policy if exists "Authenticated users create groups" on public.groups;
create policy "Authenticated users create groups" on public.groups for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "Owners update groups" on public.groups;
create policy "Owners update groups" on public.groups for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "Members view group membership" on public.group_members;
create policy "Members view group membership" on public.group_members for select to authenticated
using (public.is_group_member(group_id));
drop policy if exists "Users join themselves when creating group" on public.group_members;
create policy "Users join themselves when creating group" on public.group_members for insert to authenticated
with check (user_id = auth.uid() and public.is_group_owner(group_id));
drop policy if exists "Users update own membership" on public.group_members;
create policy "Users update own membership" on public.group_members for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.group_members from authenticated;
grant update(start_date) on public.group_members to authenticated;

drop policy if exists "Users manage only own private logs" on public.daily_logs;
create policy "Users manage only own private logs" on public.daily_logs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Group members can see checkins" on public.group_checkins;
create policy "Group members can see checkins" on public.group_checkins for select to authenticated
using (public.is_group_member(group_id));
drop policy if exists "Users manage own group checkins" on public.group_checkins;
create policy "Users manage own group checkins" on public.group_checkins for all to authenticated
using (user_id = auth.uid() and public.is_group_member(group_id))
with check (user_id = auth.uid() and public.is_group_member(group_id));

-- Secure group joining: invite codes are not exposed in public group listings.
create or replace function public.join_group_by_code(invite_code_input text)
returns void language plpgsql security definer set search_path = public
as $$
declare target_group uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  select id into target_group from public.groups
    where invite_code = upper(trim(invite_code_input));
  if target_group is null then raise exception 'That invite code was not found.'; end if;
  insert into public.group_members(group_id,user_id,role,start_date)
    values(target_group,auth.uid(),'member',current_date)
    on conflict(group_id,user_id) do nothing;
end;
$$;
revoke all on function public.join_group_by_code(text) from public;
grant execute on function public.join_group_by_code(text) to authenticated;

-- Create a private bucket. No public read access is granted.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('private-photos','private-photos',false,8388608,array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do update set public=false, file_size_limit=8388608;

drop policy if exists "Users upload own private photos" on storage.objects;
create policy "Users upload own private photos" on storage.objects for insert to authenticated
with check (bucket_id='private-photos' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users read own private photos" on storage.objects;
create policy "Users read own private photos" on storage.objects for select to authenticated
using (bucket_id='private-photos' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users delete own private photos" on storage.objects;
create policy "Users delete own private photos" on storage.objects for delete to authenticated
using (bucket_id='private-photos' and (storage.foldername(name))[1]=auth.uid()::text);

-- Explicit table privileges; RLS remains the row-level security boundary.
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.groups to authenticated;
grant select, insert on public.group_members to authenticated;
grant update(start_date) on public.group_members to authenticated;
grant select, insert, update, delete on public.daily_logs to authenticated;
grant delete on public.group_checkins to authenticated;

-- Atomically erase the caller's own challenge records and restart date.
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
grant select, insert, update on public.group_checkins to authenticated;

-- Crew Wall: member-only messages, reactions, and check-in summaries.
-- Crew Wall tables and row-level security. Safe to run more than once.
create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint group_messages_id_group_key unique (id, group_id)
);

create index if not exists group_messages_group_created_idx
  on public.group_messages(group_id, created_at desc);

create table if not exists public.group_reactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  message_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('💪', '🔥', '👏')),
  created_at timestamptz not null default now(),
  constraint group_reactions_message_group_fkey
    foreign key (message_id, group_id)
    references public.group_messages(id, group_id) on delete cascade,
  constraint group_reactions_once_per_emoji unique (message_id, user_id, emoji)
);

create index if not exists group_reactions_group_idx
  on public.group_reactions(group_id);

alter table public.group_messages enable row level security;
alter table public.group_reactions enable row level security;

drop policy if exists "Group members read messages" on public.group_messages;
create policy "Group members read messages" on public.group_messages
  for select to authenticated using (public.is_group_member(group_id));
drop policy if exists "Members post their own messages" on public.group_messages;
create policy "Members post their own messages" on public.group_messages
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_group_member(group_id));
drop policy if exists "Authors delete their own messages" on public.group_messages;
create policy "Authors delete their own messages" on public.group_messages
  for delete to authenticated
  using (user_id = auth.uid() and public.is_group_member(group_id));

drop policy if exists "Group members read reactions" on public.group_reactions;
create policy "Group members read reactions" on public.group_reactions
  for select to authenticated using (public.is_group_member(group_id));
drop policy if exists "Members add their own reactions" on public.group_reactions;
create policy "Members add their own reactions" on public.group_reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_group_member(group_id));
drop policy if exists "Authors remove their own reactions" on public.group_reactions;
create policy "Authors remove their own reactions" on public.group_reactions
  for delete to authenticated
  using (user_id = auth.uid() and public.is_group_member(group_id));

grant select, insert, delete on public.group_messages to authenticated;
grant select, insert, delete on public.group_reactions to authenticated;

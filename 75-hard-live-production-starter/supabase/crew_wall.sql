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

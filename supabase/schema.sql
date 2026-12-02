-- ============================================================
-- Tinder prototype — Supabase schema, RLS, storage and realtime
-- Run this once in the Supabase SQL Editor.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  age integer check (age is null or (age >= 18 and age <= 120)),
  gender text,
  job text,
  city text,
  area text,
  distance_km integer not null default 0 check (distance_km >= 0),
  bio text,
  interests text[] not null default '{}',
  prompt_label text,
  prompt_answer text,
  looking_for text,
  is_verified boolean not null default false,
  is_top_pick boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  unique (profile_id, position)
);

create table if not exists public.swipes (
  id uuid primary key default gen_random_uuid(),
  swiper_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  direction text not null check (direction in ('like', 'pass', 'super')),
  created_at timestamptz not null default now(),
  unique (swiper_id, target_id),
  check (swiper_id <> target_id)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists swipes_target_idx on public.swipes (target_id);
create index if not exists profile_photos_profile_idx on public.profile_photos (profile_id, position);
create index if not exists matches_user_a_idx on public.matches (user_a);
create index if not exists matches_user_b_idx on public.matches (user_b);
create index if not exists messages_match_created_idx on public.messages (match_id, created_at);

-- ------------------------------------------------------------
-- updated_at trigger
-- ------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------
-- Create a profile when a user signs up
-- ------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, age)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, 'new-user'), '@', 1)),
    nullif(new.raw_user_meta_data ->> 'age', '')::integer
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- Reciprocal like -> match
-- Runs as definer so clients never insert matches directly.
-- ------------------------------------------------------------

create or replace function public.create_match_on_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  reciprocal public.swipes%rowtype;
  pair_a uuid;
  pair_b uuid;
begin
  if new.direction = 'pass' then
    return new;
  end if;

  select *
    into reciprocal
    from public.swipes
   where swiper_id = new.target_id
     and target_id = new.swiper_id
     and direction in ('like', 'super')
   limit 1;

  if found then
    pair_a := least(new.swiper_id, new.target_id);
    pair_b := greatest(new.swiper_id, new.target_id);

    insert into public.matches (user_a, user_b)
    values (pair_a, pair_b)
    on conflict (user_a, user_b) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_swipe_create_match on public.swipes;
create trigger on_swipe_create_match
after insert on public.swipes
for each row execute function public.create_match_on_like();

-- ------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.profile_photos enable row level security;
alter table public.swipes enable row level security;
alter table public.matches enable row level security;
alter table public.messages enable row level security;

-- Profiles: signed-in users can browse; only the owner can edit.
drop policy if exists "Profiles are readable by signed-in users" on public.profiles;
create policy "Profiles are readable by signed-in users"
on public.profiles for select
to authenticated
using (true);

drop policy if exists "Users insert their own profile" on public.profiles;
create policy "Users insert their own profile"
on public.profiles for insert
to authenticated
with check (id = auth.uid());

drop policy if exists "Users update their own profile" on public.profiles;
create policy "Users update their own profile"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- Photos metadata: everyone signed in can view, owner can manage.
drop policy if exists "Profile photos are readable by signed-in users" on public.profile_photos;
create policy "Profile photos are readable by signed-in users"
on public.profile_photos for select
to authenticated
using (true);

drop policy if exists "Users manage their own photo metadata" on public.profile_photos;
create policy "Users manage their own photo metadata"
on public.profile_photos for all
to authenticated
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

-- Swipes: private to the swiper. Delete is used by Rewind.
drop policy if exists "Users read their own swipes" on public.swipes;
create policy "Users read their own swipes"
on public.swipes for select
to authenticated
using (swiper_id = auth.uid());

drop policy if exists "Users create their own swipes" on public.swipes;
create policy "Users create their own swipes"
on public.swipes for insert
to authenticated
with check (swiper_id = auth.uid());

drop policy if exists "Users delete their own swipes" on public.swipes;
create policy "Users delete their own swipes"
on public.swipes for delete
to authenticated
using (swiper_id = auth.uid());

-- Matches: only the two members can read. Inserts come from the trigger.
drop policy if exists "Users read their own matches" on public.matches;
create policy "Users read their own matches"
on public.matches for select
to authenticated
using (auth.uid() in (user_a, user_b));

-- Messages: only match members can read. Sender must be the current user.
drop policy if exists "Users read messages in their matches" on public.messages;
create policy "Users read messages in their matches"
on public.messages for select
to authenticated
using (
  exists (
    select 1
    from public.matches m
    where m.id = messages.match_id
      and auth.uid() in (m.user_a, m.user_b)
  )
);

drop policy if exists "Users send messages in their matches" on public.messages;
create policy "Users send messages in their matches"
on public.messages for insert
to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1
    from public.matches m
    where m.id = messages.match_id
      and auth.uid() in (m.user_a, m.user_b)
  )
);

drop policy if exists "Users mark messages read in their matches" on public.messages;
create policy "Users mark messages read in their matches"
on public.messages for update
to authenticated
using (
  exists (
    select 1
    from public.matches m
    where m.id = messages.match_id
      and auth.uid() in (m.user_a, m.user_b)
  )
)
with check (
  exists (
    select 1
    from public.matches m
    where m.id = messages.match_id
      and auth.uid() in (m.user_a, m.user_b)
  )
);

-- ------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------

grant usage on schema public to authenticated;
grant select on public.profiles, public.profile_photos, public.matches to authenticated;
grant insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.profile_photos to authenticated;
grant select, insert, delete on public.swipes to authenticated;
grant select, insert, update on public.messages to authenticated;

-- ------------------------------------------------------------
-- Storage bucket for profile photos
-- ------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Profile photos are publicly readable" on storage.objects;
create policy "Profile photos are publicly readable"
on storage.objects for select
using (bucket_id = 'profile-photos');

drop policy if exists "Users upload their own profile photos" on storage.objects;
create policy "Users upload their own profile photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users update their own profile photos" on storage.objects;
create policy "Users update their own profile photos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users delete their own profile photos" on storage.objects;
create policy "Users delete their own profile photos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- SVG is included so the illustrated demo assets can be uploaded. Remove
-- 'image/svg+xml' from the bucket allow-list before accepting user uploads.

-- ------------------------------------------------------------
-- Realtime for chat
-- ------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;

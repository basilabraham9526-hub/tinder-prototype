-- Accounts, cleanup and tighter message-read access.
-- Run once in the Supabase SQL Editor after schema.sql.

-- Real user uploads only: no SVG (scriptable) in the photo bucket.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
where id = 'profile-photos';

-- Mark messages read through an RPC that can only set read_at.
create or replace function public.mark_messages_read(p_match_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.messages
     set read_at = now()
   where match_id = p_match_id
     and read_at is null
     and sender_id <> auth.uid()
     and exists (
       select 1 from public.matches m
        where m.id = p_match_id
          and auth.uid() in (m.user_a, m.user_b)
     );
$$;

revoke all on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;

drop policy if exists "Users mark messages read in their matches" on public.messages;
revoke update on public.messages from authenticated;

-- Let a signed-in user delete their own account (cascades to profile, swipes,
-- matches, messages and photo metadata). Photo files are removed client-side.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

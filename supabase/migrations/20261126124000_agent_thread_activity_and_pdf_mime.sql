-- Keep cross-device thread lists ordered by the latest message and permit private PDF artifacts.
update storage.buckets
set allowed_mime_types = case
  when 'application/pdf' = any(coalesce(allowed_mime_types, array[]::text[]))
    then allowed_mime_types
  else array_append(coalesce(allowed_mime_types, array[]::text[]), 'application/pdf')
end
where id = 'agent-artifacts';

create or replace function public.bump_agent_thread_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  update public.agent_threads
  set updated_at = greatest(coalesce(updated_at, new.created_at), new.created_at)
  where id = new.thread_id
    and user_id = new.user_id;
  return new;
end;
$function$;

drop trigger if exists agent_messages_bump_thread_activity on public.agent_messages;

create trigger agent_messages_bump_thread_activity
after insert on public.agent_messages
for each row
execute function public.bump_agent_thread_activity();

create index if not exists agent_threads_user_activity_idx
  on public.agent_threads(user_id, incognito, updated_at desc, id desc);

revoke all on function public.bump_agent_thread_activity() from public, anon, authenticated;
comment on function public.bump_agent_thread_activity() is
  'Updates a conversation activity timestamp whenever a message is inserted, enabling account-wide conversation sync.';

begin;

-- Keep the persisted event contract in sync with the event names emitted by
-- Agent V2. Preserve the legacy event names for older Android clients.
alter table public.agent_run_events
  drop constraint if exists agent_run_events_event_type_check;

alter table public.agent_run_events
  add constraint agent_run_events_event_type_check
  check (event_type in (
    'planning',
    'skill_loaded',
    'tool_started',
    'tool_completed',
    'awaiting_approval',
    'assistant_delta',
    'completed',
    'failed',
    'cancelled',
    'route_selected',
    'skill_activated',
    'server_tool_started',
    'server_tool_completed',
    'tool_validation_failed',
    'build_plan_started',
    'build_plan_completed',
    'build_file_started',
    'build_file_completed',
    'build_retry_scheduled',
    'block.completed'
  ));

-- Idempotency keys belong to one exact user submission. A reused key with
-- different text, thread, or attachments must fail rather than replay an old run.
create or replace function public.begin_agent_run(
  p_user_id uuid,
  p_thread_id uuid,
  p_message text,
  p_client_message_id text default null,
  p_attachments jsonb default '[]'::jsonb
)
returns table(run_id uuid, created boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_run_id uuid;
  inserted_message_id uuid;
  existing_run_id uuid;
  existing_thread_id uuid;
  existing_content jsonb;
begin
  if not exists (
    select 1 from public.agent_threads t
    where t.id = p_thread_id and t.user_id = p_user_id
  ) then
    raise exception 'THREAD_NOT_FOUND';
  end if;

  insert into public.agent_runs(thread_id,user_id,status)
  values(p_thread_id,p_user_id,'planning')
  returning id into new_run_id;

  insert into public.agent_run_state(run_id,provider,pending_tool_calls)
  values(new_run_id,'openai','[]'::jsonb);

  if p_client_message_id is null then
    insert into public.agent_messages(thread_id,user_id,run_id,role,content)
    values(
      p_thread_id,p_user_id,new_run_id,'user',
      jsonb_build_object('text',coalesce(p_message,''),'attachments',coalesce(p_attachments,'[]'::jsonb))
    )
    returning id into inserted_message_id;
  else
    insert into public.agent_messages(thread_id,user_id,run_id,role,content,client_message_id)
    values(
      p_thread_id,p_user_id,new_run_id,'user',
      jsonb_build_object('text',coalesce(p_message,''),'attachments',coalesce(p_attachments,'[]'::jsonb)),
      p_client_message_id
    )
    on conflict (user_id,client_message_id)
      where role = 'user' and client_message_id is not null
    do nothing
    returning id into inserted_message_id;
  end if;

  if inserted_message_id is null then
    delete from public.agent_runs where id = new_run_id;
    select m.run_id,m.thread_id,m.content
      into existing_run_id,existing_thread_id,existing_content
    from public.agent_messages m
    where m.user_id = p_user_id
      and m.role = 'user'
      and m.client_message_id = p_client_message_id
    limit 1;

    if existing_run_id is null
      or existing_thread_id <> p_thread_id
      or coalesce(existing_content->>'text','') <> coalesce(p_message,'')
      or coalesce(existing_content->'attachments','[]'::jsonb) <> coalesce(p_attachments,'[]'::jsonb)
    then
      raise exception 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST';
    end if;

    return query select existing_run_id,false;
    return;
  end if;

  return query select new_run_id,true;
end;
$$;

revoke all on function public.begin_agent_run(uuid,uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.begin_agent_run(uuid,uuid,text,text,jsonb) to service_role;

commit;

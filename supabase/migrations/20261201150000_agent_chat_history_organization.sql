-- Persistent organization for DexCalc account conversation history.
-- Existing conversations remain intact; incognito threads stay out of the library.
begin;

create table if not exists public.agent_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_projects_id_user_unique unique (id, user_id)
);

create unique index if not exists agent_projects_user_name_lower_uidx
  on public.agent_projects (user_id, lower(name));

alter table public.agent_threads
  add column if not exists archived_at timestamptz null,
  add column if not exists pinned_at timestamptz null,
  add column if not exists project_id uuid null;

alter table public.agent_threads
  drop constraint if exists agent_threads_project_owner_fk;

alter table public.agent_threads
  add constraint agent_threads_project_owner_fk
  foreign key (project_id, user_id)
  references public.agent_projects(id, user_id)
  on delete set null (project_id);

create index if not exists agent_threads_active_history_idx
  on public.agent_threads (user_id, updated_at desc, id desc)
  where incognito = false and archived_at is null;

create index if not exists agent_threads_archived_history_idx
  on public.agent_threads (user_id, updated_at desc, id desc)
  where incognito = false and archived_at is not null;

create index if not exists agent_threads_pinned_history_idx
  on public.agent_threads (user_id, pinned_at desc, updated_at desc)
  where incognito = false and archived_at is null and pinned_at is not null;

create index if not exists agent_threads_project_history_idx
  on public.agent_threads (user_id, project_id, updated_at desc, id desc)
  where incognito = false and archived_at is null;

alter table public.agent_projects enable row level security;
revoke all on public.agent_projects from public, anon, authenticated;
grant select on public.agent_projects to authenticated;
grant all on public.agent_projects to service_role;

drop policy if exists agent_projects_read_own on public.agent_projects;
create policy agent_projects_read_own on public.agent_projects
  for select to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.set_agent_thread_pin(
  p_user_id uuid,
  p_thread_id uuid,
  p_pinned boolean,
  p_pin_limit integer default 5
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_thread public.agent_threads%rowtype;
  v_count integer;
  v_limit integer := greatest(1, least(coalesce(p_pin_limit, 5), 5));
begin
  if p_user_id is null or p_thread_id is null or p_pinned is null then
    raise exception 'THREAD_PIN_REQUEST_INVALID';
  end if;

  -- Serializes pin attempts per account, so two devices cannot exceed the cap.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select * into v_thread
  from public.agent_threads
  where id = p_thread_id
    and user_id = p_user_id
    and incognito = false
    and archived_at is null
  for update;

  if not found then
    raise exception 'THREAD_NOT_FOUND';
  end if;

  if p_pinned and v_thread.pinned_at is null then
    select count(*)::integer into v_count
    from public.agent_threads
    where user_id = p_user_id
      and incognito = false
      and archived_at is null
      and pinned_at is not null;

    if v_count >= v_limit then
      raise exception 'PIN_LIMIT_REACHED';
    end if;

    update public.agent_threads
    set pinned_at = now(), updated_at = now()
    where id = p_thread_id and user_id = p_user_id;
  elsif not p_pinned and v_thread.pinned_at is not null then
    update public.agent_threads
    set pinned_at = null, updated_at = now()
    where id = p_thread_id and user_id = p_user_id;
  end if;

  select * into v_thread
  from public.agent_threads
  where id = p_thread_id and user_id = p_user_id;

  select count(*)::integer into v_count
  from public.agent_threads
  where user_id = p_user_id
    and incognito = false
    and archived_at is null
    and pinned_at is not null;

  return jsonb_build_object(
    'threadId', p_thread_id,
    'pinnedAt', v_thread.pinned_at,
    'pinCount', v_count,
    'pinLimit', v_limit
  );
end;
$function$;

create or replace function public.manage_agent_threads(
  p_user_id uuid,
  p_action text,
  p_thread_ids uuid[],
  p_project_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_ids uuid[];
  v_owned_count integer;
  v_affected_count integer;
  v_deleted_ids uuid[];
  v_threads jsonb;
begin
  if p_user_id is null
    or p_action is null
    or p_action not in ('archive', 'unarchive', 'move', 'delete')
    or p_thread_ids is null then
    raise exception 'THREAD_BULK_REQUEST_INVALID';
  end if;

  select array_agg(distinct thread_id)
  into v_ids
  from unnest(p_thread_ids) as input(thread_id)
  where thread_id is not null;

  if v_ids is null or cardinality(v_ids) < 1 or cardinality(v_ids) > 100 then
    raise exception 'THREAD_IDS_INVALID';
  end if;

  select count(*)::integer into v_owned_count
  from public.agent_threads
  where user_id = p_user_id
    and incognito = false
    and id = any(v_ids);

  if v_owned_count <> cardinality(v_ids) then
    raise exception 'THREAD_NOT_FOUND';
  end if;

  if p_action = 'move' and p_project_id is not null and not exists (
    select 1 from public.agent_projects
    where id = p_project_id and user_id = p_user_id
  ) then
    raise exception 'PROJECT_NOT_FOUND';
  end if;

  if p_action = 'delete' then
    with deleted as (
      delete from public.agent_threads
      where user_id = p_user_id and id = any(v_ids)
      returning id
    )
    select array_agg(id) into v_deleted_ids from deleted;

    return jsonb_build_object(
      'action', 'delete',
      'deletedIds', to_jsonb(coalesce(v_deleted_ids, array[]::uuid[])),
      'affectedCount', coalesce(cardinality(v_deleted_ids), 0)
    );
  end if;

  if p_action = 'archive' then
    update public.agent_threads
    set archived_at = coalesce(archived_at, now()),
        pinned_at = null,
        updated_at = now()
    where user_id = p_user_id and id = any(v_ids);
  elsif p_action = 'unarchive' then
    update public.agent_threads
    set archived_at = null, updated_at = now()
    where user_id = p_user_id and id = any(v_ids);
  elsif p_action = 'move' then
    update public.agent_threads
    set project_id = p_project_id, updated_at = now()
    where user_id = p_user_id and id = any(v_ids);
  end if;

  get diagnostics v_affected_count = row_count;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'title', title,
    'createdAt', created_at,
    'updatedAt', updated_at,
    'archivedAt', archived_at,
    'pinnedAt', pinned_at,
    'projectId', project_id
  ) order by updated_at desc, id desc), '[]'::jsonb)
  into v_threads
  from public.agent_threads
  where user_id = p_user_id and id = any(v_ids);

  return jsonb_build_object(
    'action', p_action,
    'affectedCount', v_affected_count,
    'threads', v_threads
  );
end;
$function$;


create or replace function public.create_agent_project(
  p_user_id uuid,
  p_name text,
  p_thread_ids uuid[] default array[]::uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_project public.agent_projects%rowtype;
  v_ids uuid[];
  v_owned_count integer;
  v_moved_ids uuid[];
begin
  if p_user_id is null or p_name is null
    or char_length(btrim(p_name)) < 1
    or char_length(btrim(p_name)) > 40 then
    raise exception 'PROJECT_NAME_INVALID';
  end if;

  if cardinality(coalesce(p_thread_ids, array[]::uuid[])) > 100
    or exists (
      select 1 from unnest(coalesce(p_thread_ids, array[]::uuid[])) as input(thread_id)
      where thread_id is null
    ) then
    raise exception 'THREAD_IDS_INVALID';
  end if;

  select array_agg(distinct thread_id)
  into v_ids
  from unnest(coalesce(p_thread_ids, array[]::uuid[])) as input(thread_id)
  where thread_id is not null;

  if cardinality(coalesce(v_ids, array[]::uuid[])) > 0 then
    select count(*)::integer into v_owned_count
    from public.agent_threads
    where user_id = p_user_id
      and incognito = false
      and id = any(v_ids);

    if v_owned_count <> cardinality(v_ids) then
      raise exception 'THREAD_NOT_FOUND';
    end if;
  end if;

  begin
    insert into public.agent_projects(user_id, name)
    values (p_user_id, btrim(p_name))
    returning * into v_project;
  exception when unique_violation then
    raise exception 'PROJECT_NAME_TAKEN';
  end;

  if cardinality(coalesce(v_ids, array[]::uuid[])) > 0 then
    with moved as (
      update public.agent_threads
      set project_id = v_project.id,
          updated_at = now()
      where user_id = p_user_id
        and id = any(v_ids)
        and incognito = false
      returning id
    )
    select coalesce(array_agg(id), array[]::uuid[])
    into v_moved_ids
    from moved;
  else
    v_moved_ids := array[]::uuid[];
  end if;

  return jsonb_build_object(
    'project', jsonb_build_object(
      'id', v_project.id,
      'name', v_project.name,
      'createdAt', v_project.created_at,
      'updatedAt', v_project.updated_at,
      'threadCount', cardinality(coalesce(v_moved_ids, array[]::uuid[]))
    ),
    'movedThreadIds', to_jsonb(coalesce(v_moved_ids, array[]::uuid[]))
  );
end;
$function$;

revoke all on function public.create_agent_project(uuid, text, uuid[]) from public, anon, authenticated;
grant execute on function public.create_agent_project(uuid, text, uuid[]) to service_role;

create or replace function public.list_agent_projects(p_user_id uuid)
returns table(
  id uuid,
  name text,
  created_at timestamptz,
  updated_at timestamptz,
  thread_count bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select
    p.id,
    p.name,
    p.created_at,
    p.updated_at,
    count(t.id) filter (where t.incognito = false and t.archived_at is null) as thread_count
  from public.agent_projects p
  left join public.agent_threads t
    on t.project_id = p.id and t.user_id = p.user_id
  where p.user_id = p_user_id
  group by p.id, p.name, p.created_at, p.updated_at
  order by p.updated_at desc, p.name asc;
$function$;

drop function if exists public.search_agent_threads(uuid, text, integer);

create function public.search_agent_threads(
  p_user_id uuid,
  p_query text,
  p_limit integer default 50
)
returns table(
  id uuid,
  title text,
  created_at timestamptz,
  updated_at timestamptz,
  archived_at timestamptz,
  pinned_at timestamptz,
  project_id uuid
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_query text := lower(btrim(coalesce(p_query, '')));
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
begin
  if p_user_id is null or char_length(v_query) < 2 or char_length(v_query) > 120 then
    raise exception 'THREAD_SEARCH_QUERY_INVALID';
  end if;

  return query
  select distinct
    t.id,
    t.title,
    t.created_at,
    t.updated_at,
    t.archived_at,
    t.pinned_at,
    t.project_id
  from public.agent_threads t
  where t.user_id = p_user_id
    and t.incognito = false
    and t.archived_at is null
    and (
      position(v_query in lower(t.title)) > 0
      or exists (
        select 1
        from public.agent_messages m
        where m.thread_id = t.id
          and m.user_id = p_user_id
          and m.is_hidden = false
          and position(v_query in lower(m.content::text)) > 0
      )
    )
  order by t.pinned_at desc nulls last, t.updated_at desc, t.id desc
  limit v_limit;
end;
$function$;

revoke all on function public.set_agent_thread_pin(uuid, uuid, boolean, integer) from public, anon, authenticated;
revoke all on function public.manage_agent_threads(uuid, text, uuid[], uuid) from public, anon, authenticated;
revoke all on function public.list_agent_projects(uuid) from public, anon, authenticated;
revoke all on function public.search_agent_threads(uuid, text, integer) from public, anon, authenticated;

grant execute on function public.set_agent_thread_pin(uuid, uuid, boolean, integer) to service_role;
grant execute on function public.manage_agent_threads(uuid, text, uuid[], uuid) to service_role;
grant execute on function public.list_agent_projects(uuid) to service_role;
grant execute on function public.search_agent_threads(uuid, text, integer) to service_role;

comment on table public.agent_projects is
  'Private per-account grouping for conversations shown in DexCalc chat history.';
comment on column public.agent_threads.archived_at is
  'Non-null means the conversation is hidden from the active chat list and visible in Archived.';
comment on column public.agent_threads.pinned_at is
  'Non-null means the conversation is pinned; pin count is enforced transactionally per account.';
comment on column public.agent_threads.project_id is
  'Optional owner-validated project grouping. The composite foreign key prevents cross-account assignment.';

commit;

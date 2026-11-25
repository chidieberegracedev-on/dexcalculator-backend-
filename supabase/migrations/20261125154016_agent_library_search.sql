-- Two-stage, owner-scoped DexCalc Library search.
-- Stage one returns metadata only; source content is retrieved by authenticated server tools.

alter table public.agent_artifacts
  add column if not exists search_vector tsvector
  generated always as (
    setweight(
      to_tsvector(
        'simple',
        coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(entry_file, '') || ' ' || coalesce(download_file_name, '') || ' ' || coalesce(artifact_type, '')
      ),
      'A'
    )
  ) stored;

alter table public.agent_artifact_files
  add column if not exists search_vector tsvector
  generated always as (
    setweight(
      to_tsvector('simple', coalesce(relative_path, '') || ' ' || coalesce(file_name, '') || ' ' || coalesce(content_type, '')),
      'A'
    )
  ) stored;

alter table public.agent_attachments
  add column if not exists search_vector tsvector
  generated always as (
    setweight(
      to_tsvector('simple', coalesce(original_filename, '') || ' ' || coalesce(content_type, '')),
      'A'
    ) ||
    setweight(
      to_tsvector('simple', coalesce(summary, '')),
      'B'
    )
  ) stored;

create index if not exists agent_artifacts_search_vector_idx
  on public.agent_artifacts using gin (search_vector);

create index if not exists agent_artifact_files_search_vector_idx
  on public.agent_artifact_files using gin (search_vector);

create index if not exists agent_attachments_search_vector_idx
  on public.agent_attachments using gin (search_vector);

create or replace function public.search_agent_library(
  p_user_id uuid,
  p_thread_id uuid,
  p_query text,
  p_scope text default 'user_library',
  p_kind text default 'all',
  p_limit integer default 8
)
returns table (
  resource_type text,
  resource_id uuid,
  title text,
  description text,
  mime_type text,
  artifact_type text,
  page_count integer,
  file_count integer,
  byte_size bigint,
  entry_file text,
  summary text,
  source_thread_id uuid,
  source_thread_title text,
  created_at timestamptz,
  matched_files jsonb,
  search_rank real
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
  with params as (
    select
      p_user_id as user_id,
      p_thread_id as thread_id,
      websearch_to_tsquery('simple', left(coalesce(p_query, ''), 1000)) as query,
      p_scope as scope,
      p_kind as kind,
      greatest(1, least(coalesce(p_limit, 8), 10)) as row_limit
  ),
  artifact_matches as (
    select
      'generated_artifact'::text as resource_type,
      a.id as resource_id,
      a.title,
      a.description,
      a.download_content_type as mime_type,
      a.artifact_type,
      null::integer as page_count,
      a.file_count,
      a.byte_size,
      a.entry_file,
      null::text as summary,
      a.thread_id as source_thread_id,
      t.title as source_thread_title,
      a.created_at,
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'path', f.relative_path,
            'fileName', f.file_name,
            'contentType', f.content_type,
            'byteSize', f.byte_size
          ) order by f.relative_path
        )
        from public.agent_artifact_files f
        where f.artifact_id = a.id
          and f.user_id = p.user_id
      ), '[]'::jsonb) as matched_files,
      (
        ts_rank(a.search_vector, p.query)
        + coalesce((
          select max(ts_rank(f.search_vector, p.query))
          from public.agent_artifact_files f
          where f.artifact_id = a.id
            and f.user_id = p.user_id
            and f.search_vector @@ p.query
        ), 0)
      )::real as search_rank
    from params p
    join public.agent_artifacts a on a.user_id = p.user_id
    join public.agent_threads t on t.id = a.thread_id and t.user_id = p.user_id
    where p.kind in ('all', 'generated_artifact')
      and p.scope in ('current_thread', 'user_library')
      and a.status = 'ready'
      and (
        (p.scope = 'current_thread' and a.thread_id = p.thread_id)
        or
        (p.scope = 'user_library' and t.incognito = false
          and not exists (
            select 1 from public.agent_threads current_thread
            where current_thread.id = p.thread_id
              and current_thread.user_id = p.user_id
              and current_thread.incognito = true
          ))
      )
      and (
        a.search_vector @@ p.query
        or exists (
          select 1 from public.agent_artifact_files f
          where f.artifact_id = a.id
            and f.user_id = p.user_id
            and f.search_vector @@ p.query
        )
      )
  ),
  attachment_matches as (
    select
      'uploaded_file'::text as resource_type,
      a.id as resource_id,
      a.original_filename as title,
      ''::text as description,
      a.content_type as mime_type,
      'uploaded_file'::text as artifact_type,
      a.page_count,
      1::integer as file_count,
      a.byte_size,
      a.original_filename as entry_file,
      left(coalesce(a.summary, ''), 800) as summary,
      a.thread_id as source_thread_id,
      t.title as source_thread_title,
      a.created_at,
      '[]'::jsonb as matched_files,
      ts_rank(a.search_vector, p.query)::real as search_rank
    from params p
    join public.agent_attachments a on a.user_id = p.user_id
    join public.agent_threads t on t.id = a.thread_id and t.user_id = p.user_id
    where p.kind in ('all', 'uploaded_file')
      and p.scope in ('current_thread', 'user_library')
      and a.status = 'ready'
      and a.extraction_status = 'ready'
      and (
        (p.scope = 'current_thread' and a.thread_id = p.thread_id)
        or
        (p.scope = 'user_library' and t.incognito = false
          and not exists (
            select 1 from public.agent_threads current_thread
            where current_thread.id = p.thread_id
              and current_thread.user_id = p.user_id
              and current_thread.incognito = true
          ))
      )
      and (
        a.search_vector @@ p.query
        or exists (
          select 1 from public.agent_attachment_chunks c
          where c.attachment_id = a.id
            and c.user_id = p.user_id
            and c.thread_id = a.thread_id
            and c.search_vector @@ p.query
        )
      )
  ),
  combined as (
    select * from artifact_matches
    union all
    select * from attachment_matches
  )
  select *
  from combined
  order by search_rank desc, created_at desc
  limit (select row_limit from params);
$function$;

revoke all on function public.search_agent_library(uuid, uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.search_agent_library(uuid, uuid, text, text, text, integer)
  to service_role;

comment on function public.search_agent_library(uuid, uuid, text, text, text, integer) is
  'Two-stage DexCalc Library discovery. Returns owner-scoped metadata only; artifact/file contents require a separate server-side read.';

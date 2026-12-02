-- DexCalc AI Chat Spec v1.2 — Phase 2 artifact source retention and typed preview.
begin;

alter table public.agent_artifacts
  add column if not exists message_id uuid null references public.agent_messages(id) on delete set null,
  add column if not exists format text null,
  add column if not exists source_format text null,
  add column if not exists source_content text null,
  add column if not exists preview_kind text null,
  add column if not exists version integer not null default 1;

alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_format_check;
alter table public.agent_artifacts
  add constraint agent_artifacts_format_check
  check (format is null or format in ('pdf','md','txt','csv','json','html','docx','xlsx','pptx'));

alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_source_format_check;
alter table public.agent_artifacts
  add constraint agent_artifacts_source_format_check
  check (source_format is null or source_format in ('markdown','plain','csv','json','html','sheets_json','slides_json','files'));

alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_preview_kind_check;
alter table public.agent_artifacts
  add constraint agent_artifacts_preview_kind_check
  check (preview_kind is null or preview_kind in ('pdf','markdown','text','code','table','slides','website','image'));

alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_version_check;
alter table public.agent_artifacts
  add constraint agent_artifacts_version_check check (version >= 1);

create index if not exists agent_artifacts_message_idx
  on public.agent_artifacts(message_id) where message_id is not null;
create index if not exists agent_artifacts_thread_version_idx
  on public.agent_artifacts(user_id,thread_id,download_file_name,version desc);

-- Keep Office files private in the same bucket as existing artifacts.
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct mime)
  from unnest(coalesce(allowed_mime_types,array[]::text[]) || array[
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]::text[]) as mime
)
where id = 'agent-artifacts';

comment on column public.agent_artifacts.source_content is
  'Original UTF-8 model source retained for typed preview and future artifact edits. Binary output remains in private storage.';
comment on column public.agent_artifacts.message_id is
  'Assistant message row that owns this generated artifact.';
comment on column public.agent_artifacts.version is
  'Version number within the same user/thread/file-name artifact lineage.';

commit;

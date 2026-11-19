-- Private storage and metadata for AI-generated websites and downloadable files.
-- All artifact access is mediated by the authenticated Vercel backend.
insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'agent-artifacts',
  'agent-artifacts',
  false,
  10485760,
  array[
    'text/html',
    'application/zip',
    'text/css',
    'application/javascript',
    'text/javascript',
    'application/json',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/xml',
    'image/svg+xml'
  ]::text[]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.agent_artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  block_id text not null,
  artifact_type text not null check (artifact_type in ('website','file')),
  title text not null,
  description text not null default '',
  entry_file text not null,
  preview_storage_path text null,
  download_storage_path text not null unique,
  download_file_name text not null,
  download_content_type text not null,
  file_count integer not null check (file_count between 1 and 12),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 2097152),
  status text not null default 'ready' check (status in ('ready','deleted','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_artifact_preview_type_check
    check ((artifact_type = 'website' and preview_storage_path is not null)
        or (artifact_type = 'file' and preview_storage_path is null)),
  constraint agent_artifact_owner_path_check
    check (download_storage_path like user_id::text || '/' || thread_id::text || '/%')
);

create unique index if not exists agent_artifacts_run_block_unique
  on public.agent_artifacts(run_id, block_id);
create index if not exists agent_artifacts_user_thread_created_idx
  on public.agent_artifacts(user_id, thread_id, created_at desc);

alter table public.agent_artifacts enable row level security;
revoke all on table public.agent_artifacts from public, anon, authenticated;
grant all on table public.agent_artifacts to service_role;

comment on table public.agent_artifacts is
  'Private AI-generated website and file artifacts. Reads and writes are mediated by the authenticated Vercel backend.';

-- DexCalc generated artifacts: HTML previews and downloadable project files.
-- All objects are private; Vercel mediates metadata and signed access.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'agent-artifacts',
  'agent-artifacts',
  false,
  20971520,
  array[
    'text/html',
    'text/plain',
    'text/css',
    'text/javascript',
    'application/javascript',
    'application/zip',
    'application/pdf',
    'application/json',
    'image/svg+xml'
  ]::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.agent_artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  run_id uuid null references public.agent_runs(id) on delete set null,
  storage_path text not null unique,
  file_name text not null,
  title text not null,
  content_type text not null,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 20971520),
  artifact_type text not null check (artifact_type in ('html','zip','file')),
  sha256 text null check (sha256 is null or sha256 ~ '^[a-fA-F0-9]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_artifacts_filename_length check (char_length(file_name) between 1 and 180),
  constraint agent_artifacts_title_length check (char_length(title) between 1 and 160),
  constraint agent_artifacts_storage_path_owner_prefix
    check (storage_path like user_id::text || '/' || thread_id::text || '/%')
);

create index if not exists agent_artifacts_user_thread_created_idx
  on public.agent_artifacts(user_id, thread_id, created_at desc);
create index if not exists agent_artifacts_run_idx
  on public.agent_artifacts(run_id) where run_id is not null;

alter table public.agent_artifacts enable row level security;
revoke all on table public.agent_artifacts from public, anon, authenticated;
grant all on table public.agent_artifacts to service_role;

comment on table public.agent_artifacts is
  'Private AI-generated HTML previews and downloadable files; all access is mediated by authenticated Vercel endpoints.';

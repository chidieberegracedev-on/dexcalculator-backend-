-- Expand private website bundles to the Agent Block Spec's 10 MiB source limit.
-- Keep generated project files private and mediate every download through Vercel.

update storage.buckets
set file_size_limit = 20971520,
    public = false
where id = 'agent-artifacts';

alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_byte_size_check;

alter table public.agent_artifacts
  add constraint agent_artifacts_byte_size_check
  check (byte_size > 0 and byte_size <= 10485760);

create table if not exists public.agent_artifact_files (
  id uuid primary key default gen_random_uuid(),
  artifact_id uuid not null references public.agent_artifacts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  relative_path text not null,
  file_name text not null,
  content_type text not null,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 5242880),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  constraint agent_artifact_files_path_length check (char_length(relative_path) between 1 and 180),
  constraint agent_artifact_files_unique_path unique (artifact_id, relative_path),
  constraint agent_artifact_files_owner_path_check
    check (storage_path like user_id::text || '/%')
);

create index if not exists agent_artifact_files_owner_artifact_idx
  on public.agent_artifact_files(user_id, artifact_id);

alter table public.agent_artifact_files enable row level security;
revoke all on table public.agent_artifact_files from public, anon, authenticated;
grant all on table public.agent_artifact_files to service_role;

comment on table public.agent_artifact_files is
  'Private source files inside generated website bundles; signed per-file download links are issued only by the authenticated Vercel backend.';

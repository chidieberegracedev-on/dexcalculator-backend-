-- DexCalc Agent Phase 4: user-controlled, evidence-backed memory.
-- Memory is off by default; server-side service-role access only for writes.

alter table public.agent_threads
  add column if not exists incognito boolean not null default false;

create table if not exists public.agent_memory_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  consent_version text,
  consented_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint agent_memory_consent_consistency check (
    (enabled = false) or (consent_version is not null and consented_at is not null)
  )
);

create table if not exists public.agent_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('profile','preference','financial_context','project','episodic')),
  key text not null check (char_length(key) between 1 and 80),
  value text not null check (char_length(value) between 1 and 500),
  confidence real not null default 1 check (confidence >= 0 and confidence <= 1),
  evidence_message_id uuid references public.agent_messages(id) on delete set null,
  source_type text not null default 'auto' check (source_type in ('auto','user_edit')),
  pinned boolean not null default false,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  search_vector tsvector generated always as (to_tsvector('simple', key || ' ' || value)) stored
);

create unique index if not exists agent_memories_user_kind_key_active_idx
  on public.agent_memories(user_id, kind, lower(key))
  where deleted_at is null;
create index if not exists agent_memories_user_kind_active_idx
  on public.agent_memories(user_id, kind, pinned desc, last_used_at desc)
  where deleted_at is null;
create index if not exists agent_memories_search_idx
  on public.agent_memories using gin(search_vector);

create table if not exists public.agent_memory_history (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.agent_memories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  old_value text,
  new_value text,
  action text not null check (action in ('add','update','delete','restore','user_edit')),
  changed_at timestamptz not null default now()
);
create index if not exists agent_memory_history_user_changed_idx
  on public.agent_memory_history(user_id, changed_at desc);

create table if not exists public.agent_memory_jobs (
  run_id uuid primary key references public.agent_runs(id) on delete cascade,
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued','processing','completed','skipped','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  operations_count integer not null default 0 check (operations_count >= 0),
  error_code text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_memory_jobs_user_status_idx
  on public.agent_memory_jobs(user_id, status, created_at desc);

alter table public.agent_memory_settings enable row level security;
alter table public.agent_memories enable row level security;
alter table public.agent_memory_history enable row level security;
alter table public.agent_memory_jobs enable row level security;

revoke all on public.agent_memory_settings from public, anon, authenticated;
revoke all on public.agent_memories from public, anon, authenticated;
revoke all on public.agent_memory_history from public, anon, authenticated;
revoke all on public.agent_memory_jobs from public, anon, authenticated;

grant select on public.agent_memory_settings to authenticated;
grant select on public.agent_memories to authenticated;
grant select on public.agent_memory_history to authenticated;

drop policy if exists agent_memory_settings_read_own on public.agent_memory_settings;
create policy agent_memory_settings_read_own on public.agent_memory_settings
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists agent_memories_read_own on public.agent_memories;
create policy agent_memories_read_own on public.agent_memories
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists agent_memory_history_read_own on public.agent_memory_history;
create policy agent_memory_history_read_own on public.agent_memory_history
  for select to authenticated using ((select auth.uid()) = user_id);

comment on table public.agent_memory_settings is
  'Explicit user consent and global pause state for DexCalc Agent memory. New users default to disabled.';
comment on table public.agent_memories is
  'Evidence-backed facts explicitly stated by the user. Backend-only writes; users can read their own records.';
comment on table public.agent_memory_history is
  'Version history of user memory changes. Cascades on memory deletion.';
comment on table public.agent_memory_jobs is
  'Durable per-run memory extractor state. Memory extraction is gated by AGENT_V2, consent and thread incognito state.';
comment on column public.agent_threads.incognito is
  'When true, this thread neither reads nor writes cross-thread user memory.';

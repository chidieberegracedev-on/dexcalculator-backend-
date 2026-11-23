-- Preserve prior user-summary versions when memory facts are changed.
-- The latest invalidated version is never injected into future prompts.
alter table public.agent_summaries
  add column if not exists invalidated boolean not null default false;

create unique index if not exists agent_summaries_user_version_unique_idx
  on public.agent_summaries(user_id, kind, version)
  where kind = 'user' and thread_id is null;

grant all on public.agent_memory_settings to service_role;
grant all on public.agent_memories to service_role;
grant all on public.agent_memory_history to service_role;
grant all on public.agent_memory_jobs to service_role;
grant all on public.agent_summaries to service_role;

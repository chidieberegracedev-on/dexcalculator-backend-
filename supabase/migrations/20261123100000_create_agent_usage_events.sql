create table if not exists public.agent_usage_events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_response_id text,
  component text not null,
  model text,
  response_status text not null default 'unknown',
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  cached_input_tokens bigint not null default 0 check (cached_input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  total_tokens bigint not null default 0 check (total_tokens >= 0),
  created_at timestamptz not null default now()
);

create unique index if not exists agent_usage_events_provider_response_uidx
  on public.agent_usage_events (provider_response_id)
  where provider_response_id is not null;

create index if not exists agent_usage_events_user_created_idx
  on public.agent_usage_events (user_id, created_at desc);

create index if not exists agent_usage_events_run_created_idx
  on public.agent_usage_events (run_id, created_at asc);

alter table public.agent_usage_events enable row level security;

revoke all on public.agent_usage_events from anon, authenticated;
grant select on public.agent_usage_events to authenticated;

drop policy if exists agent_usage_events_read_own on public.agent_usage_events;
create policy agent_usage_events_read_own on public.agent_usage_events
  for select to authenticated
  using ((select auth.uid()) = user_id);

grant all on public.agent_usage_events to service_role;

-- Writes are performed only by the server using its private Supabase service role.
-- No service-role credential is included in model input or Android responses.

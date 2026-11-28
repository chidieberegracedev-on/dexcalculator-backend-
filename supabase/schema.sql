-- DexCalc cloud agent infrastructure only.
-- The Android Room database remains the source of truth for financial app data.
-- Apply only to the dedicated DexCalc Supabase project.

create extension if not exists pgcrypto;

create table if not exists public.agent_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  summary text,
  next_message_seq integer not null default 0,
  deleted_at timestamptz null,
  incognito boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_threads_user_updated_idx
  on public.agent_threads (user_id, updated_at desc);

create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content jsonb not null default '{}'::jsonb,
  seq integer not null,
  client_message_id text,
  provider_response_id text,
  status text not null default 'completed'
    check (status in ('sending','running','completed','failed')),
  is_hidden boolean not null default false,
  parent_id uuid null references public.agent_messages(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists agent_messages_thread_created_idx
  on public.agent_messages (thread_id, created_at asc);
create index if not exists agent_messages_user_created_idx
  on public.agent_messages (user_id, created_at desc);
create unique index if not exists agent_messages_thread_seq_uidx
  on public.agent_messages(thread_id, seq);
create unique index if not exists agent_messages_user_client_message_uidx
  on public.agent_messages(user_id, client_message_id)
  where role='user' and client_message_id is not null;

create or replace function public.assign_agent_message_seq()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $
begin
  if new.seq is null then
    update public.agent_threads
      set next_message_seq = next_message_seq + 1
      where id = new.thread_id and user_id = new.user_id
      returning next_message_seq into new.seq;
    if new.seq is null then raise exception 'THREAD_NOT_FOUND'; end if;
  end if;
  return new;
end;
$;

drop trigger if exists agent_messages_assign_seq on public.agent_messages;
create trigger agent_messages_assign_seq
before insert on public.agent_messages
for each row execute function public.assign_agent_message_seq();

create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'queued'
    check (status in (
      'queued', 'planning', 'running', 'awaiting_tool',
      'awaiting_approval', 'completed', 'failed', 'cancelled'
    )),
  response jsonb,
  error jsonb,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists agent_runs_user_updated_idx
  on public.agent_runs (user_id, updated_at desc);
create index if not exists agent_runs_thread_started_idx
  on public.agent_runs (thread_id, started_at desc);

alter table public.agent_messages
  add column if not exists run_id uuid references public.agent_runs(id) on delete set null;
create index if not exists agent_messages_run_created_idx
  on public.agent_messages(run_id, seq asc) where run_id is not null;
create unique index if not exists agent_messages_assistant_response_uidx
  on public.agent_messages(run_id, provider_response_id)
  where role='assistant' and run_id is not null and provider_response_id is not null;
create unique index if not exists agent_messages_one_visible_assistant_per_run_uidx
  on public.agent_messages(run_id)
  where role='assistant' and run_id is not null and is_hidden=false;

create table if not exists public.agent_run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in (
    'planning', 'skill_loaded', 'tool_started', 'tool_completed',
    'awaiting_approval', 'assistant_delta', 'completed', 'failed', 'cancelled'
  )),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists agent_run_events_run_id_idx
  on public.agent_run_events (run_id, id asc);
create index if not exists agent_run_events_user_created_idx
  on public.agent_run_events (user_id, created_at desc);

create table if not exists public.agent_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_start date not null default date_trunc('month', now())::date,
  request_count integer not null default 0 check (request_count >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  estimated_cost_usd numeric(12, 6) not null default 0 check (estimated_cost_usd >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, period_start)
);

create index if not exists agent_usage_user_period_idx
  on public.agent_usage (user_id, period_start desc);

-- Provider interaction IDs, pending tool call payloads and other orchestration
-- state must not be available through the public Supabase Data API.
create table if not exists public.agent_run_state (
  run_id uuid primary key references public.agent_runs(id) on delete cascade,
  provider text not null default 'gemini',
  provider_interaction_id text,
  pending_tool_calls jsonb not null default '[]'::jsonb,
  pending_approval jsonb,
  provider_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.agent_threads enable row level security;
alter table public.agent_messages enable row level security;
alter table public.agent_runs enable row level security;
alter table public.agent_run_events enable row level security;
alter table public.agent_usage enable row level security;
alter table public.agent_run_state enable row level security;

-- Users may read their own cloud agent history. All writes go through the
-- authenticated Vercel API and its server-only database credential.
revoke all on public.agent_threads from anon, authenticated;
revoke all on public.agent_messages from anon, authenticated;
revoke all on public.agent_runs from anon, authenticated;
revoke all on public.agent_run_events from anon, authenticated;
revoke all on public.agent_usage from anon, authenticated;
grant select on public.agent_threads to authenticated;
grant select on public.agent_messages to authenticated;
grant select on public.agent_runs to authenticated;
grant select on public.agent_run_events to authenticated;
grant select on public.agent_usage to authenticated;

grant all on public.agent_threads to service_role;
grant all on public.agent_messages to service_role;
grant all on public.agent_runs to service_role;
grant all on public.agent_run_events to service_role;
grant all on public.agent_usage to service_role;
grant all on public.agent_run_state to service_role;
grant usage, select on sequence public.agent_run_events_id_seq to service_role;

drop policy if exists agent_threads_read_own on public.agent_threads;
create policy agent_threads_read_own on public.agent_threads
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists agent_messages_read_own on public.agent_messages;
create policy agent_messages_read_own on public.agent_messages
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists agent_runs_read_own on public.agent_runs;
create policy agent_runs_read_own on public.agent_runs
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists agent_run_events_read_own on public.agent_run_events;
create policy agent_run_events_read_own on public.agent_run_events
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists agent_usage_read_own on public.agent_usage;
create policy agent_usage_read_own on public.agent_usage
  for select to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.agent_run_state is
  'Gemini interaction and pending-action state. Server-only; client roles have no table privileges.';

-- DexCalc Agent v1.1 reliability and idempotency support.
-- Additive only: preserves existing conversations and current Android compatibility.

alter table public.agent_messages
  add column if not exists run_id uuid references public.agent_runs(id) on delete set null,
  add column if not exists client_message_id text,
  add column if not exists provider_response_id text;

create index if not exists agent_messages_run_created_idx
  on public.agent_messages(run_id, created_at asc)
  where run_id is not null;

create unique index if not exists agent_messages_user_client_message_uidx
  on public.agent_messages(user_id, client_message_id)
  where role = 'user' and client_message_id is not null;

create unique index if not exists agent_messages_assistant_response_uidx
  on public.agent_messages(run_id, provider_response_id)
  where role = 'assistant' and run_id is not null and provider_response_id is not null;

create unique index if not exists agent_messages_tool_call_uidx
  on public.agent_messages(run_id, (content->>'toolCallId'))
  where role = 'tool' and run_id is not null and content ? 'toolCallId';

create unique index if not exists agent_run_events_tool_call_uidx
  on public.agent_run_events(run_id, event_type, (payload->>'toolCallId'))
  where event_type in ('tool_started','tool_completed') and payload ? 'toolCallId';

alter table public.agent_run_state
  add column if not exists processing_lease_token uuid,
  add column if not exists processing_lease_until timestamptz,
  add column if not exists last_processed_response_id text;

-- One poller at a time may process a retrieved background Response.
create or replace function public.claim_agent_run_processing(
  p_run_id uuid,
  p_lease_token uuid,
  p_lease_seconds integer default 30
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer;
begin
  update public.agent_run_state
  set processing_lease_token = p_lease_token,
      processing_lease_until = now() + make_interval(secs => greatest(10, least(coalesce(p_lease_seconds, 30), 120))),
      updated_at = now()
  where run_id = p_run_id
    and (processing_lease_token is null or processing_lease_until < now());
  get diagnostics affected = row_count;
  return affected = 1;
end;
$$;

create or replace function public.release_agent_run_processing(
  p_run_id uuid,
  p_lease_token uuid,
  p_processed_response_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer;
begin
  update public.agent_run_state
  set processing_lease_token = null,
      processing_lease_until = null,
      last_processed_response_id = coalesce(p_processed_response_id, last_processed_response_id),
      updated_at = now()
  where run_id = p_run_id
    and processing_lease_token = p_lease_token;
  get diagnostics affected = row_count;
  return affected = 1;
end;
$$;

revoke all on function public.claim_agent_run_processing(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_agent_run_processing(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_agent_run_processing(uuid, uuid, integer) to service_role;
grant execute on function public.release_agent_run_processing(uuid, uuid, text) to service_role;

create table if not exists public.agent_tool_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tool_call_id text not null,
  tool_id text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  unique (run_id, tool_call_id)
);

create index if not exists agent_tool_results_user_created_idx
  on public.agent_tool_results(user_id, created_at desc);

alter table public.agent_tool_results enable row level security;
revoke all on public.agent_tool_results from public, anon, authenticated;
grant all on public.agent_tool_results to service_role;

comment on column public.agent_messages.client_message_id is
  'Client-generated idempotency identifier for one intentional user submission.';
comment on column public.agent_messages.provider_response_id is
  'OpenAI Responses API response ID used to make assistant persistence idempotent.';
comment on function public.claim_agent_run_processing(uuid, uuid, integer) is
  'Atomic lease: prevents concurrent status pollers from processing the same background response.';

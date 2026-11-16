-- Move internal agent orchestration state to the exposed public schema.
-- Keep it inaccessible to anon/authenticated roles; only service_role has table privileges.
create table if not exists public.agent_run_state (
  run_id uuid primary key references public.agent_runs(id) on delete cascade,
  provider text not null default 'gemini',
  provider_interaction_id text,
  pending_tool_calls jsonb not null default '[]'::jsonb,
  pending_approval jsonb,
  provider_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

do $$
begin
  if to_regclass('private.agent_run_state') is not null then
    insert into public.agent_run_state (
      run_id, provider, provider_interaction_id, pending_tool_calls,
      pending_approval, provider_state, updated_at
    )
    select
      run_id, provider, provider_interaction_id, pending_tool_calls,
      pending_approval, provider_state, updated_at
    from private.agent_run_state
    on conflict (run_id) do update set
      provider = excluded.provider,
      provider_interaction_id = excluded.provider_interaction_id,
      pending_tool_calls = excluded.pending_tool_calls,
      pending_approval = excluded.pending_approval,
      provider_state = excluded.provider_state,
      updated_at = excluded.updated_at;
  end if;
end
$$;

alter table public.agent_run_state enable row level security;
revoke all on public.agent_run_state from anon, authenticated;
grant all on public.agent_run_state to service_role;
comment on table public.agent_run_state is
  'Gemini interaction and pending-action state. Server-only; client roles have no table privileges.';

drop table if exists private.agent_run_state;
drop schema if exists private;

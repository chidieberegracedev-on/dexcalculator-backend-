-- DexCalc Agent Phase 2: owned context, versioned thread summaries and message branches.
alter table public.agent_messages add column if not exists parent_id uuid, add column if not exists edited_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='agent_messages_parent_id_fkey' and conrelid='public.agent_messages'::regclass) then
    alter table public.agent_messages add constraint agent_messages_parent_id_fkey
      foreign key (parent_id) references public.agent_messages(id) on delete set null;
  end if;
end $$;
create index if not exists agent_messages_parent_id_idx on public.agent_messages(parent_id) where parent_id is not null;
create table if not exists public.agent_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid references public.agent_threads(id) on delete cascade,
  kind text not null check (kind in ('thread','user')),
  version integer not null check (version > 0),
  content jsonb not null,
  covers_to_message uuid references public.agent_messages(id) on delete set null,
  token_count integer check (token_count is null or token_count >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, thread_id, kind, version)
);
create index if not exists agent_summaries_thread_version_idx on public.agent_summaries(user_id,thread_id,kind,version desc);
alter table public.agent_summaries enable row level security;
revoke all on public.agent_summaries from public, anon, authenticated;
grant select on public.agent_summaries to authenticated;
drop policy if exists agent_summaries_read_own on public.agent_summaries;
create policy agent_summaries_read_own on public.agent_summaries for select to authenticated using ((select auth.uid())=user_id);
comment on column public.agent_messages.parent_id is 'Optional parent message for edited/regenerated conversation branches. Null means the current linear timeline.';
comment on table public.agent_summaries is 'Versioned, server-generated summaries. Backend service role writes; authenticated users may read only their own summaries.';

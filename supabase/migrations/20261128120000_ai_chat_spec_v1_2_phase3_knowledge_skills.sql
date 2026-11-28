-- DexCalc AI Chat Spec v1.2 — Phase 3 knowledge-only skills.
begin;

create table if not exists public.agent_knowledge_skills (
  id text primary key
    check (id ~ '^[a-z0-9][a-z0-9_-]{1,79}$'),
  name text not null
    check (char_length(btrim(name)) between 1 and 120),
  description text not null
    check (char_length(btrim(description)) between 1 and 280),
  triggers text[] not null default '{}'::text[]
    check (
      cardinality(triggers) between 1 and 32
      and not exists (
        select 1 from unnest(triggers) trigger
        where char_length(btrim(trigger)) < 1 or char_length(btrim(trigger)) > 80
      )
    ),
  instructions text not null
    check (char_length(btrim(instructions)) between 1 and 12000),
  enabled boolean not null default false,
  version text not null default '0.1.0'
    check (char_length(btrim(version)) between 1 and 32),
  kind text not null default 'knowledge'
    check (kind = 'knowledge'),
  token_budget integer not null default 500
    check (token_budget between 100 and 1500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_knowledge_skills_enabled_idx
  on public.agent_knowledge_skills(enabled, id)
  where enabled = true;
create index if not exists agent_knowledge_skills_triggers_gin_idx
  on public.agent_knowledge_skills using gin(triggers);

alter table public.agent_knowledge_skills enable row level security;
revoke all on table public.agent_knowledge_skills from public, anon, authenticated;
grant all on table public.agent_knowledge_skills to service_role;

comment on table public.agent_knowledge_skills is
  'Enabled knowledge-only instructions for DexCalc Agent. Knowledge rows can never grant Android tools or response blocks; capability skills remain code-reviewed.';
comment on column public.agent_knowledge_skills.kind is
  'Always knowledge. This table intentionally cannot store capability skills.';
comment on column public.agent_knowledge_skills.instructions is
  'Trusted administrator-authored instruction text, capped at 12,000 characters and 1,500 token budget.';

commit;

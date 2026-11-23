alter table public.agent_runs
  add column if not exists route text,
  add column if not exists model text,
  add column if not exists skills text[] not null default '{}',
  add column if not exists tools text[] not null default '{}';

comment on column public.agent_runs.route is
  'Selected DexCalc agent route for this run (chat, calc, plan, schedule, document, visual, build, app).';
comment on column public.agent_runs.model is
  'OpenAI model selected for this run.';
comment on column public.agent_runs.skills is
  'Skill IDs activated by the server-side route planner.';
comment on column public.agent_runs.tools is
  'Android tool IDs exposed to the model for this run after server/device intersection.';

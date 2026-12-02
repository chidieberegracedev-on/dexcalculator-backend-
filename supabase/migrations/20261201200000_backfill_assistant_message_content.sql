-- Assistant placeholder rows created by begin_agent_run were never filled in: the final reply was
-- only stored on agent_runs.response, so history showed empty replies. Copy it across.
update public.agent_messages m
set content = r.response,
    status = 'completed'
from public.agent_runs r
where m.run_id = r.id
  and m.role = 'assistant'
  and m.is_hidden = false
  and m.status = 'running'
  and r.status = 'completed'
  and jsonb_typeof(r.response) = 'object'
  and coalesce(m.content ->> 'text', '') = '';

update public.agent_messages m
set content = jsonb_build_object('text', 'This request could not be completed. Please try again.'),
    status = 'failed'
from public.agent_runs r
where m.run_id = r.id
  and m.role = 'assistant'
  and m.is_hidden = false
  and m.status = 'running'
  and r.status in ('failed', 'cancelled')
  and coalesce(m.content ->> 'text', '') = '';

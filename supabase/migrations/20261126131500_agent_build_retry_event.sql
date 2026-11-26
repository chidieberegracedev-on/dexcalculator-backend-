-- Allow the durable build worker to record retry scheduling events.
alter table public.agent_run_events
  drop constraint if exists agent_run_events_event_type_check;

alter table public.agent_run_events
  add constraint agent_run_events_event_type_check
  check (event_type in (
    'planning',
    'skill_loaded',
    'tool_started',
    'tool_completed',
    'awaiting_approval',
    'assistant_delta',
    'completed',
    'failed',
    'cancelled',
    'route_selected',
    'skill_activated',
    'server_tool_started',
    'server_tool_completed',
    'tool_validation_failed',
    'build_plan_started',
    'build_plan_completed',
    'build_file_started',
    'build_file_completed',
    'build_retry_scheduled',
    'block.completed'
  ));

/** Canonical event types persisted in public.agent_run_events. Keep the SQL constraint in sync. */
export const AGENT_RUN_EVENT_TYPES = [
  "planning",
  "provider_incomplete",
  "skill_loaded",
  "tool_started",
  "tool_completed",
  "awaiting_approval",
  "assistant_delta",
  "completed",
  "failed",
  "cancelled",
  "route_selected",
  "skill_activated",
  "server_tool_started",
  "server_tool_completed",
  "tool_validation_failed",
  "build_plan_started",
  "build_plan_completed",
  "build_file_started",
  "build_file_completed",
  "build_retry_scheduled",
  "block.completed",
] as const;

export type AgentRunEventType = typeof AGENT_RUN_EVENT_TYPES[number];

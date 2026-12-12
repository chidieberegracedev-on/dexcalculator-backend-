/**
 * Resource management for multi-step web research.
 *
 * The agent decides how deep to go (it may issue many searches/page reads in parallel per round). The server only
 * enforces ceilings that protect cost and the serverless time limit. When a ceiling is reached the model is NOT
 * cut off with a canned error: it is asked to write the final answer from the evidence it already has.
 *
 * Environment (all optional):
 *   AGENT_RESEARCH_MAX_ROUNDS      model<->tool rounds per answer          default 14
 *   AGENT_RESEARCH_MAX_TOOL_CALLS  individual search/read/YouTube calls    default 48
 *   AGENT_RESEARCH_BUDGET_MS       wall-clock time spent researching       default 45000
 * Raise AGENT_RESEARCH_BUDGET_MS only together with the function maxDuration of the deployment.
 */
export interface ResearchBudget { maxRounds: number; maxToolCalls: number; maxMs: number }
export interface ResearchState { rounds: number; toolCalls: number; startedAtMs: number }
export type ResearchStop = "rounds" | "tool_calls" | "time" | null;

const intFrom = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? Math.min(max, Math.floor(n)) : fallback;
};

export function readResearchBudget(env: Record<string, string | undefined>): ResearchBudget {
  return {
    maxRounds: intFrom(env.AGENT_RESEARCH_MAX_ROUNDS, 14, 1, 40),
    maxToolCalls: intFrom(env.AGENT_RESEARCH_MAX_TOOL_CALLS, 48, 1, 200),
    maxMs: intFrom(env.AGENT_RESEARCH_BUDGET_MS, 45_000, 5_000, 280_000),
  };
}

/** Whether another round of tool calls may run, given what has been used so far. */
export function researchStop(budget: ResearchBudget, state: ResearchState, nowMs: number, pendingCalls: number): ResearchStop {
  if (state.rounds >= budget.maxRounds) return "rounds";
  if (state.toolCalls + pendingCalls > budget.maxToolCalls) return "tool_calls";
  if (state.rounds > 0 && nowMs - state.startedAtMs >= budget.maxMs) return "time";
  return null;
}

export const RESEARCH_STOP_MESSAGE =
  "The research budget for this answer is used up, so this tool call was not run. Write the final answer now from the evidence already gathered. Say plainly which parts you could not verify or check. Do not call more tools.";

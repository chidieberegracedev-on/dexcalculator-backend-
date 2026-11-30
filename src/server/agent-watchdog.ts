export interface AgentWatchdogRun {
  id: string;
  status: string;
  started_at?: string | null;
  updated_at?: string | null;
}

/** Select only abandoned planning/running runs; tool and approval waits are intentional. */
export function getStaleAgentRunIds(
  runs: readonly AgentWatchdogRun[],
  lastEventAtByRunId: ReadonlyMap<string, string>,
  now = Date.now(),
  staleAfterMs = 120_000,
): string[] {
  const cutoff = now - staleAfterMs;
  return runs.filter((run) => {
    if (run.status !== "planning" && run.status !== "running") return false;
    const timestamps = [run.updated_at, run.started_at, lastEventAtByRunId.get(run.id)]
      .filter((value): value is string => typeof value === "string")
      .map((value) => Date.parse(value))
      .filter((value) => Number.isFinite(value));
    return timestamps.length > 0 && Math.max(...timestamps) < cutoff;
  }).map((run) => run.id);
}

/**
 * Server-side specialist skill discovery. Search is metadata-only; load returns
 * only the exact requested skill after checking device prerequisites.
 */
import { getAgentSkillAvailability, searchAgentSkills } from "./agent-skill-manager.js";

export type AgentSkillToolName = "agent_skill_search" | "agent_skill_load";
export interface AgentSkillToolCall {
  callId: string;
  name: AgentSkillToolName;
  arguments: Record<string, unknown>;
}

const TOOL_DECLARATIONS = [
  {
    type: "function",
    name: "agent_skill_search",
    description: "Search DexCalc's specialist skills by a focused capability query. Returns at most three metadata-only matches; it does not load instructions or enable tools.",
    strict: true,
    parameters: {
      type: "object",
      properties: { query: { type: "string", minLength: 2, maxLength: 120 } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "agent_skill_load",
    description: "Load one exact specialist skill by ID. The server checks current device tools and context before returning its instructions.",
    strict: true,
    parameters: {
      type: "object",
      properties: { skill_id: { type: "string", minLength: 1, maxLength: 80 } },
      required: ["skill_id"],
      additionalProperties: false,
    },
  },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getAgentSkillToolDeclarations(): Array<Record<string, unknown>> {
  return TOOL_DECLARATIONS.map((item) => item as unknown as Record<string, unknown>);
}

export function parseAgentSkillToolCalls(response: { output?: Array<Record<string, unknown>> }): AgentSkillToolCall[] {
  const calls: AgentSkillToolCall[] = [];
  for (const item of response.output ?? []) {
    if (item.type !== "function_call"
      || (item.name !== "agent_skill_search" && item.name !== "agent_skill_load")) continue;
    const callId = typeof item.call_id === "string" ? item.call_id : "";
    if (!callId) throw new Error("AGENT_SKILL_TOOL_CALL_ID_MISSING");
    let parsed: unknown = item.arguments;
    if (typeof parsed === "string") {
      try { parsed = JSON.parse(parsed); } catch { parsed = null; }
    }
    calls.push({ callId, name: item.name, arguments: isRecord(parsed) ? parsed : {} });
  }
  return calls;
}

export function executeAgentSkillToolCall(args: {
  call: AgentSkillToolCall;
  availableToolIds: readonly string[];
  availableContextIds: readonly string[];
}): Record<string, unknown> {
  if (args.call.name === "agent_skill_search") {
    const query = typeof args.call.arguments.query === "string" ? args.call.arguments.query.trim() : "";
    if (Object.keys(args.call.arguments).some((key) => key !== "query") || query.length < 2 || query.length > 120) {
      return { ok: false, code: "INVALID_SKILL_SEARCH_ARGUMENTS", message: "Provide one focused query between 2 and 120 characters." };
    }
    return { ok: true, query, results: searchAgentSkills(query, 3), notice: "Search results contain metadata only. Load one exact skill ID for its instructions." };
  }

  const skillId = typeof args.call.arguments.skill_id === "string" ? args.call.arguments.skill_id.trim() : "";
  if (Object.keys(args.call.arguments).some((key) => key !== "skill_id") || !skillId) {
    return { ok: false, code: "INVALID_SKILL_LOAD_ARGUMENTS", message: "Provide one exact skill_id." };
  }
  const availability = getAgentSkillAvailability({
    skillId,
    availableToolIds: args.availableToolIds,
    availableContextIds: args.availableContextIds,
  });
  if (!availability.skill) return { ok: false, code: "SKILL_NOT_FOUND", skillId, message: "No skill matches that exact ID. Search the catalogue first." };
  if (!availability.ready) {
    return {
      ok: false,
      code: "SKILL_NOT_AVAILABLE_FOR_DEVICE",
      skillId,
      missingTools: availability.missingTools,
      missingContext: availability.missingContext,
      message: "This device does not currently advertise all prerequisites. Do not assume missing tools or context are available.",
    };
  }
  const skill = availability.skill;
  return {
    ok: true,
    skill: {
      id: skill.id, name: skill.name, version: skill.version,
      allowedTools: [...skill.allowedTools], allowedBlocks: [...skill.allowedBlocks],
      promptModules: [...skill.promptModules], tokenBudget: skill.tokenBudget,
      instructions: skill.instructions,
    },
    notice: "Only this requested skill was loaded. Tool access remains restricted by original user intent and device allowlist.",
  };
}

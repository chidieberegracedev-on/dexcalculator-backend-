/**
 * Server-side specialist skill discovery.
 * Capability skills are code-reviewed packages; knowledge skills are fetched
 * from the admin-managed Supabase catalogue and can never add tools or blocks.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAgentSkillAvailability, searchAgentSkills } from "./agent-skill-manager.js";
import { filterAllowedBlockTypesForRoute } from "./agent-routing.js";

export type AgentSkillToolName = "agent_skill_search" | "agent_skill_load";
export interface AgentSkillToolCall {
  callId: string;
  name: AgentSkillToolName;
  arguments: Record<string, unknown>;
}

export interface AgentKnowledgeSkill {
  id: string;
  kind: "knowledge";
  name: string;
  description: string;
  version: string;
  triggers: string[];
  tokenBudget: number;
  instructions: string;
}

const TOOL_DECLARATIONS = [
  {
    type: "function",
    name: "agent_skill_search",
    description: "Search DexCalc capability and knowledge skills by a focused query. Returns the best metadata-only matches; it does not load instructions or enable tools. Search by what the person needs (for example calculations, documents, phone actions, plans, files to build).",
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
    description: "Load one exact skill ID returned by agent_skill_search. There is no fixed limit: load every skill the request needs, and several in one step when more than one applies. Knowledge skills grant no tools or blocks.",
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

function cleanKnowledgeSkillRow(value: unknown): AgentKnowledgeSkill | null {
  if (!isRecord(value) || value.kind !== "knowledge" || value.enabled !== true) return null;
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const description = typeof value.description === "string" ? value.description.trim() : "";
  const version = typeof value.version === "string" ? value.version.trim() : "";
  const instructions = typeof value.instructions === "string" ? value.instructions.trim() : "";
  const triggers = Array.isArray(value.triggers)
    ? value.triggers.filter((item): item is string => typeof item === "string")
      .map((item) => item.trim()).filter((item) => item.length >= 1 && item.length <= 80).slice(0, 32)
    : [];
  const tokenBudget = Number(value.token_budget);
  if (!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(id)
    || !name || name.length > 120 || !description || description.length > 280
    || !version || version.length > 32 || !triggers.length
    || !instructions || instructions.length > 12000
    || !Number.isInteger(tokenBudget) || tokenBudget < 100 || tokenBudget > 1500) return null;
  return { id, kind: "knowledge", name, description, version, triggers, tokenBudget, instructions };
}

/** Reads only enabled knowledge rows. Capability skills never come from the database. */
let cachedKnowledgeSkills: AgentKnowledgeSkill[] | null = null;
let cachedKnowledgeSkillsAt = 0;
const KNOWLEDGE_SKILLS_CACHE_MS = 60_000;

export async function loadEnabledKnowledgeSkills(db: SupabaseClient): Promise<AgentKnowledgeSkill[]> {
  if (cachedKnowledgeSkills && Date.now() - cachedKnowledgeSkillsAt < KNOWLEDGE_SKILLS_CACHE_MS) {
    const cached: AgentKnowledgeSkill[] = cachedKnowledgeSkills;
    return cached.map((skill: AgentKnowledgeSkill) => ({ ...skill, triggers: [...skill.triggers] }));
  }
  const { data, error } = await (db as any).from("agent_knowledge_skills")
    .select("id,kind,name,description,version,triggers,instructions,token_budget,enabled")
    .eq("enabled", true)
    .order("id", { ascending: true })
    .limit(100);
  if (error) throw new Error("AGENT_KNOWLEDGE_SKILLS_READ_FAILED");
  const loadedSkills = (data ?? []).map(cleanKnowledgeSkillRow)
    .filter((skill: AgentKnowledgeSkill | null): skill is AgentKnowledgeSkill => skill !== null);
  cachedKnowledgeSkills = loadedSkills;
  cachedKnowledgeSkillsAt = Date.now();
  return loadedSkills.map((skill: AgentKnowledgeSkill) => ({ ...skill, triggers: [...skill.triggers] }));
}

function relevance(query: string, fields: string[]): number {
  const terms = [...new Set(query.toLowerCase().split(/[^a-z0-9_.-]+/).filter((term) => term.length > 1))];
  let score = 0;
  const normalized = fields.map((field) => field.toLowerCase());
  for (const term of terms) {
    if (normalized.some((field) => field === term)) score += 10;
    if (normalized.some((field) => field.includes(term))) score += 2;
  }
  return score;
}

const MAX_SKILLS_PER_RUN = 40;

export function validateAgentSkillLoadLimit(args: {
  skillId: string;
  kind: "capability" | "knowledge";
  loadedSkillIds: readonly string[];
  onDemandCapabilitySkillIds: readonly string[];
}): { ok: true; duplicate: boolean } | { ok: false; code: string } {
  const loaded = new Set(args.loadedSkillIds);
  if (loaded.has(args.skillId)) return { ok: true, duplicate: true };
  // No practical limit on how many skills one answer may use; this only stops a runaway loop far above the catalogue size.
  if (loaded.size >= MAX_SKILLS_PER_RUN) return { ok: false, code: "SKILL_LOAD_LIMIT_REACHED" };
  return { ok: true, duplicate: false };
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
  knowledgeSkills?: readonly AgentKnowledgeSkill[];
  currentRoute?: string;
}): Record<string, unknown> {
  if (args.call.name === "agent_skill_search") {
    const query = typeof args.call.arguments.query === "string" ? args.call.arguments.query.trim() : "";
    if (Object.keys(args.call.arguments).some((key) => key !== "query") || query.length < 2 || query.length > 120) {
      return { ok: false, code: "INVALID_SKILL_SEARCH_ARGUMENTS", message: "Provide one focused query between 2 and 120 characters." };
    }
    const staticResults = searchAgentSkills(query, 6, args.currentRoute).map((skill) => ({
      ...skill,
      allowedBlocks: filterAllowedBlockTypesForRoute(args.currentRoute ?? "", skill.allowedBlocks),
    }));
    const knowledgeResults = (args.knowledgeSkills ?? []).map((skill) => ({
      id: skill.id,
      kind: "knowledge" as const,
      name: skill.name,
      description: skill.description,
      version: skill.version,
      routes: [] as string[],
      triggers: [...skill.triggers],
      requiresTools: [] as string[],
      requiresContext: [] as string[],
      allowedBlocks: [] as string[],
    }));
    const combined = [
      ...staticResults.map((skill, index) => ({ skill, score: 30 - index })),
      ...knowledgeResults.map((skill) => ({
        skill,
        score: relevance(query, [skill.id, skill.name, skill.description, ...skill.triggers]),
      })),
    ].filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
      .slice(0, 6).map((item) => item.skill);
    return {
      ok: true,
      query,
      results: combined,
      notice: "Search results contain metadata only. Load an exact skill ID to receive its instructions. Knowledge skills never grant tools or response blocks.",
    };
  }

  const skillId = typeof args.call.arguments.skill_id === "string" ? args.call.arguments.skill_id.trim() : "";
  if (Object.keys(args.call.arguments).some((key) => key !== "skill_id") || !skillId) {
    return { ok: false, code: "INVALID_SKILL_LOAD_ARGUMENTS", message: "Provide one exact skill_id." };
  }
  const knowledge = (args.knowledgeSkills ?? []).find((skill) => skill.id === skillId);
  if (knowledge) {
    return {
      ok: true,
      skill: {
        id: knowledge.id,
        kind: "knowledge",
        name: knowledge.name,
        version: knowledge.version,
        allowedTools: [],
        allowedBlocks: [],
        promptModules: [],
        tokenBudget: knowledge.tokenBudget,
        instructions: knowledge.instructions,
      },
      notice: "Knowledge-only instructions loaded. This skill cannot enable Android tools, permissions or response blocks.",
    };
  }

  const availability = getAgentSkillAvailability({
    skillId,
    availableToolIds: args.availableToolIds,
    availableContextIds: args.availableContextIds,
  });
  if (!availability.skill) return { ok: false, code: "SKILL_NOT_FOUND", skillId, message: "No enabled skill matches that exact ID. Search the catalogue first." };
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
      id: skill.id, kind: "capability", name: skill.name, version: skill.version,
      allowedTools: [...skill.allowedTools],
      allowedBlocks: filterAllowedBlockTypesForRoute(args.currentRoute ?? "", skill.allowedBlocks),
      promptModules: [...skill.promptModules], tokenBudget: skill.tokenBudget,
      instructions: skill.instructions,
    },
    notice: "Capability skill loaded. Tool access remains restricted by original user intent and the device allowlist.",
  };
}

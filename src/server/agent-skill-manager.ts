import { AGENT_SKILL_PACKAGES, type AgentSkillPackage } from "./agent-skills.generated.js";

type JsonRecord = Record<string, unknown>;
export type AgentSkillReadiness = "enabled" | "disabled" | "unknown";

export interface AgentSkillRegistryEntry {
  id: string;
  kind: "capability" | "knowledge";
  name: string;
  description: string;
  version: string;
  routes: string[];
  triggers: string[];
  requiresTools: string[];
  requiresContext: string[];
  allowedTools: string[];
  supportedTools: string[];
  allowedBlocks: string[];
  promptModules: string[];
  tokenBudget: number;
  enabledForDevice: boolean | null;
  readiness: AgentSkillReadiness;
  missingTools: string[];
  missingContext: string[];
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasNumericData(message: string, context: JsonRecord): boolean {
  if (Array.isArray(context.numericData) && context.numericData.length > 0) return true;
  const matches = message.match(/(?:₦|\$|€|£)?\s*\d[\d,.]*(?:\s?%?)/g) ?? [];
  return matches.length >= 2;
}

/**
 * These names describe context that the server actually supplies separately
 * from instructions. Defaults mirror buildDeviceContextInput.
 */
export function collectAvailableSkillContextIds(args: {
  clientContext?: unknown;
  hasAttachments?: boolean;
  message?: string;
}): string[] {
  const context = isRecord(args.clientContext) ? args.clientContext : {};
  const result = new Set<string>();

  if (Array.isArray(context.availableToolIds) && context.availableToolIds.length > 0) {
    result.add("availableToolIds");
  }
  if (Array.isArray(context.availableCalculatorIds)
    && context.availableCalculatorIds.some((value) => typeof value === "string" && value.trim())) {
    result.add("availableCalculatorIds");
  }
  if (args.hasAttachments) result.add("attachmentManifest");
  if (hasNumericData(args.message ?? "", context)) result.add("numericData");

  const timezone = typeof context.timezone === "string" ? context.timezone
    : typeof context.timezoneId === "string" ? context.timezoneId : "Africa/Lagos";
  const currency = typeof context.defaultCurrency === "string" ? context.defaultCurrency
    : typeof context.currency === "string" ? context.currency : "NGN";
  if (timezone.trim()) result.add("timezone");
  if (currency.trim()) result.add("defaultCurrency");

  return [...result];
}


export interface AgentSkillSearchResult {
  id: string;
  kind: "capability" | "knowledge";
  name: string;
  description: string;
  version: string;
  routes: string[];
  triggers: string[];
  requiresTools: string[];
  requiresContext: string[];
  allowedBlocks: string[];
}

export interface AgentSkillAvailability {
  skill: AgentSkillPackage | null;
  missingTools: string[];
  missingContext: string[];
  ready: boolean;
}

const SKILL_SEARCH_SYNONYMS: Record<string, string[]> = {
  "flowchart": ["visual-output"], "process": ["visual-output"], "workflow": ["visual-output"], "architecture": ["visual-output"],
  "graph": ["visual-output"], "plot": ["visual-output"], "trend": ["visual-output"], "projection": ["visual-output"],
  "loan": ["calculator-workflows"], "mortgage": ["calculator-workflows"], "interest": ["calculator-workflows"],
  "convert": ["calculator-workflows"], "currency": ["calculator-workflows"], "percentage": ["calculator-workflows"], "tax": ["calculator-workflows"],
  "reminder": ["plans-and-scheduling"], "appointment": ["plans-and-scheduling"], "due date": ["plans-and-scheduling"],
  "goal": ["financial-planning"], "budget": ["financial-planning"], "savings plan": ["financial-planning"], "milestone": ["financial-planning"],
  "pdf": ["artifact-builder"], "word": ["artifact-builder"], "docx": ["artifact-builder"], "excel": ["artifact-builder"],
  "xlsx": ["artifact-builder"], "csv": ["artifact-builder"], "markdown": ["artifact-builder"], "slides": ["artifact-builder"], "website": ["artifact-builder"],
  "email": ["native-content"], "draft": ["native-content"], "recipe": ["native-content"], "map": ["native-content"],
  "scores": ["native-content"], "images": ["native-content"],
};
const PRIMARY_SKILL_BY_ROUTE: Partial<Record<string, string>> = {
  calc: "calculator-workflows", visual: "visual-output", plan: "financial-planning",
  schedule: "plans-and-scheduling", document: "document-analysis", app: "app-control", build: "artifact-builder",
};

/** Search is metadata-only. Full instructions are returned only after an exact load. */
export function searchAgentSkills(query: string, limit = 3, currentRoute?: string): AgentSkillSearchResult[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const terms = [...new Set(normalized.split(/[^a-z0-9_.-]+/).filter((term) => term.length > 1))];
  if (!terms.length) return [];
  const synonymMatches = Object.entries(SKILL_SEARCH_SYNONYMS)
    .filter(([phrase]) => normalized.includes(phrase))
    .flatMap(([, skillIds]) => skillIds);
  const scored = AGENT_SKILL_PACKAGES.map((skill) => {
    const fields = [skill.id, skill.name, skill.description, ...skill.routes, ...skill.triggers, ...skill.requiresTools]
      .map((value) => value.toLowerCase());
    let score = 0;
    for (const term of terms) {
      if (skill.id.toLowerCase() === term) score += 12;
      if (skill.name.toLowerCase().includes(term)) score += 6;
      if (skill.triggers.some((value) => value.toLowerCase().includes(term))) score += 5;
      if (skill.routes.some((value) => value.toLowerCase() === term)) score += 4;
      if (fields.some((value) => value.includes(term))) score += 1;
    }
    if (synonymMatches.includes(skill.id)) score += 14;
    if (currentRoute && skill.routes.includes(currentRoute)) score += 20;
    return { skill, score };
  }).filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id));
  if (!scored.length && currentRoute && PRIMARY_SKILL_BY_ROUTE[currentRoute]) {
    const fallback = AGENT_SKILL_PACKAGES.find((skill) => skill.id === PRIMARY_SKILL_BY_ROUTE[currentRoute]);
    if (fallback) scored.push({ skill: fallback, score: 1 });
  }
  return scored.slice(0, Math.max(1, Math.min(5, Math.floor(limit)))).map(({ skill }) => ({
    id: skill.id, kind: skill.kind, name: skill.name, description: skill.description,
    version: skill.version, routes: [...skill.routes], triggers: [...skill.triggers],
    requiresTools: [...skill.requiresTools], requiresContext: [...skill.requiresContext],
    allowedBlocks: [...skill.allowedBlocks],
  }));
}

export function getAgentSkillAvailability(args: {
  skillId: string;
  availableToolIds: readonly string[];
  availableContextIds: readonly string[];
}): AgentSkillAvailability {
  const skill = getAgentSkillPackage(args.skillId);
  if (!skill) return { skill: null, missingTools: [], missingContext: [], ready: false };
  const availableTools = new Set(args.availableToolIds);
  const availableContext = new Set(args.availableContextIds);
  const missingTools = skill.requiresTools.filter((id) => !availableTools.has(id));
  const missingContext = skill.requiresContext.filter((id) => !availableContext.has(id));
  return { skill, missingTools, missingContext, ready: missingTools.length === 0 && missingContext.length === 0 };
}

export function getAgentSkillPackage(skillId: string): AgentSkillPackage | undefined {
  return AGENT_SKILL_PACKAGES.find((skill) => skill.id === skillId);
}

export function getAgentSkillPackages(skillIds: readonly string[]): AgentSkillPackage[] {
  const selected = new Set(skillIds);
  return AGENT_SKILL_PACKAGES.filter((skill) => selected.has(skill.id));
}

export function resolveActiveAgentSkills(args: {
  route: string;
  message?: string;
  availableToolIds: readonly string[];
  availableContextIds: readonly string[];
}): Array<{ skill: AgentSkillPackage; reason: string }> {
  const availableTools = new Set(args.availableToolIds);
  const availableContext = new Set(args.availableContextIds);
  const message = (args.message ?? "").toLowerCase();

  return AGENT_SKILL_PACKAGES
    .filter((skill) => skill.routes.includes(args.route))
    .filter((skill) => skill.requiresTools.every((toolId) => availableTools.has(toolId)))
    .filter((skill) => skill.requiresContext.every((contextId) => availableContext.has(contextId)))
    .map((skill) => {
      const matchedTrigger = skill.triggers.find((trigger) => message.includes(trigger.toLowerCase()));
      return {
        skill,
        reason: matchedTrigger
          ? `route:${args.route};trigger:${matchedTrigger}`
          : `route:${args.route};deterministic-route-match`,
      };
    });
}

export function buildActiveSkillInstructions(skillIds: readonly string[]): string[] {
  return getAgentSkillPackages(skillIds).map((skill) => {
    // Packages are deliberately compact. This conservative character budget
    // prevents a skill file from exceeding its declared prompt budget.
    const maxChars = skill.tokenBudget * 4;
    const body = skill.instructions.length <= maxChars
      ? skill.instructions
      : skill.instructions.slice(0, maxChars).replace(/\s+\S*$/, "");
    return [
      `ACTIVE SKILL: ${skill.id} (version ${skill.version})`,
      "Use this workflow only for the current route and current user request.",
      body,
    ].join("\n");
  });
}

export function getAgentSkillRegistry(args: {
  availableToolIds?: readonly string[];
  availableContextIds?: readonly string[];
} = {}): AgentSkillRegistryEntry[] {
  const knownDevice = Array.isArray(args.availableToolIds) && Array.isArray(args.availableContextIds);
  const availableTools = new Set(args.availableToolIds ?? []);
  const availableContext = new Set(args.availableContextIds ?? []);

  return AGENT_SKILL_PACKAGES.map((skill) => {
    const missingTools = knownDevice ? skill.requiresTools.filter((id) => !availableTools.has(id)) : [];
    const missingContext = knownDevice ? skill.requiresContext.filter((id) => !availableContext.has(id)) : [];
    const ready = knownDevice && missingTools.length === 0 && missingContext.length === 0;
    return {
      id: skill.id,
      kind: skill.kind,
      name: skill.name,
      description: skill.description,
      version: skill.version,
      routes: [...skill.routes],
      triggers: [...skill.triggers],
      requiresTools: [...skill.requiresTools],
      requiresContext: [...skill.requiresContext],
      allowedTools: [...skill.allowedTools],
      supportedTools: [...skill.allowedTools],
      allowedBlocks: [...skill.allowedBlocks],
      promptModules: [...skill.promptModules],
      tokenBudget: skill.tokenBudget,
      enabledForDevice: knownDevice ? ready : null,
      readiness: knownDevice ? ready ? "enabled" : "disabled" : "unknown",
      missingTools,
      missingContext,
    };
  });
}

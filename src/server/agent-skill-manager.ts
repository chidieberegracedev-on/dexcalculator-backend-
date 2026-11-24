import { AGENT_SKILL_PACKAGES, type AgentSkillPackage } from "./agent-skills.generated.js";

type JsonRecord = Record<string, unknown>;
export type AgentSkillReadiness = "enabled" | "disabled" | "unknown";

export interface AgentSkillRegistryEntry {
  id: string;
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

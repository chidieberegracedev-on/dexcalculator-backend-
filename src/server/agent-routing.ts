import {
  ANDROID_TOOL_IDS,
  getToolRiskClass,
  type AndroidToolId,
} from "./agent-tool-catalog.js";
import { resolveActiveAgentSkills } from "./agent-skill-manager.js";
import type { AgentSkillPackage } from "./agent-skills.generated.js";

export type AgentRoute =
  | "chat" | "calc" | "plan" | "schedule"
  | "document" | "visual" | "build" | "app";
export type RouteConfidence = "high" | "low";
export type AgentModelTier = "fast" | "main" | "build";

export interface AgentRoutePlan {
  route: AgentRoute;
  confidence: RouteConfidence;
  skillIds: string[];
  skillVersions?: Record<string, string>;
  skillActivationReasons?: Record<string, string>;
  /** Device capabilities remain server-side and are never copied into model instructions. */
  deviceAvailableToolIds?: AndroidToolId[];
  /** Tools permitted by the original user request, including read-only tools. */
  authorizedToolIds?: AndroidToolId[];
  availableContextIds?: string[];
  toolIds: AndroidToolId[];
  allowedBlockTypes: string[];
  modelTier: AgentModelTier;
  reasoningEffort: "none" | "low" | "medium";
  maxOutputTokens: number;
  verbosity: "low" | "medium";
}

const UNIVERSAL_BLOCKS = ["partial_result", "error_card"] as const;
const VALID_ROUTES: readonly AgentRoute[] = [
  "chat", "calc", "plan", "schedule", "document", "visual", "build", "app",
];

export const ROUTE_BLOCK_TYPES: Record<AgentRoute, readonly string[]> = {
  chat: ["paragraph", "heading", "list", "table", "code", "copy_card"],
  calc: ["paragraph", "heading", "calculation_card", "metrics", "chart", "table", "interactive_calculator", "action_buttons"],
  plan: ["paragraph", "heading", "plan_preview", "checklist", "metrics", "action_buttons"],
  schedule: ["paragraph", "heading", "schedule_preview", "action_buttons"],
  document: ["paragraph", "heading", "document_summary", "table", "list"],
  visual: ["paragraph", "heading", "chart", "diagram", "table"],
  build: ["paragraph", "website", "download", "bundle"],
  app: ["paragraph", "options", "action_buttons"],
};

const ROUTE_TOOLS: Record<AgentRoute, readonly AndroidToolId[]> = {
  chat: [],
  calc: ["calc.list", "calc.get_schema", "calc.run", "calc.save", "calc.attach_to_plan"],
  plan: [
    "plan.list", "plan.get_detail", "plan.create", "plan.rename", "plan.add_note",
    "plan.add_checklist", "plan.add_checklist_item", "plan.toggle_checklist_item",
    "plan.add_task", "plan.toggle_task", "plan.add_metric", "plan.archive", "plan.delete",
    "calc.list", "calc.get_schema", "calc.run", "calc.save", "calc.attach_to_plan",
  ],
  schedule: [
    "calendar.list_upcoming", "calendar.search", "calendar.get_detail",
    "calendar.create_task", "calendar.create_reminder", "calendar.create_event",
    "calendar.create_financial_date", "calendar.update_schedule",
    "calendar.complete_item", "calendar.snooze_reminder", "calendar.delete_item",
  ],
  document: [],
  visual: ["calc.list", "calc.get_schema", "calc.run", "history.search", "saved.search", "saved.get_detail"],
  build: [],
  app: [
    "app.navigate", "app.open_calculator", "app.search", "app.open_item",
    "app.get_capabilities", "settings.get", "settings.set_theme",
    "settings.set_currency", "settings.set_tax_country",
  ],
};

const ROUTE_LIMITS: Record<AgentRoute, number> = {
  chat: 1200, calc: 1500, plan: 2500, schedule: 1500,
  document: 3000, visual: 2500, build: 12000, app: 800,
};
const ROUTE_TIER: Record<AgentRoute, AgentModelTier> = {
  chat: "fast", calc: "fast", plan: "main", schedule: "fast",
  document: "main", visual: "fast", build: "build", app: "fast",
};
const ROUTE_EFFORT: Record<AgentRoute, AgentRoutePlan["reasoningEffort"]> = {
  chat: "none", calc: "low", plan: "medium", schedule: "low",
  document: "medium", visual: "low", build: "medium", app: "none",
};

export function hasExplicitWriteIntent(message: string, toolId: AndroidToolId): boolean {
  if (getToolRiskClass(toolId) === "READ_ONLY") return true;
  const text = message.toLowerCase();
  const patterns: Partial<Record<AndroidToolId, RegExp>> = {
    "calc.save": /\b(save|store)\b/,
    "calc.attach_to_plan": /\b(attach|add)\b.*\b(plan|goal)\b/,
    "plan.create": /\b(create|make|build|prepare|set up)\b.*\b(plan|goal|budget)\b/,
    "plan.rename": /\b(rename|change the name of)\b/,
    "plan.add_note": /\b(add|write|append)\b.*\b(note|notes)\b/,
    "plan.add_checklist": /\b(create|make|add)\b.*\b(checklist)\b/,
    "plan.add_checklist_item": /\b(add|create)\b.*\b(checklist item|item to the checklist)\b/,
    "plan.toggle_checklist_item": /\b(check off|uncheck|toggle|complete)\b.*\b(checklist item|item)\b/,
    "plan.add_task": /\b(add|create)\b.*\b(task|tasks)\b/,
    "plan.toggle_task": /\b(complete|finish|mark done|check off)\b.*\b(task|tasks)\b/,
    "plan.add_metric": /\b(add|track)\b.*\b(metric|metrics|target)\b/,
    "plan.archive": /\barchive\b/,
    "plan.delete": /\b(delete|remove|erase)\b/,
    "calendar.create_task": /\b(add|create|schedule)\b.*\b(task|tasks)\b/,
    "calendar.create_reminder": /(?:\bremind me\b|\b(create|add|set)\b.*\breminder\b)/,
    "calendar.create_event": /\b(create|add|schedule|book)\b.*\b(event|appointment|meeting)\b/,
    "calendar.create_financial_date": /\b(add|create|record|schedule)\b.*\b(financial date|payment date|tax date|due date)\b/,
    "calendar.update_schedule": /\b(reschedule|move|change|update)\b/,
    "calendar.complete_item": /\b(complete|finish|mark done)\b/,
    "calendar.snooze_reminder": /\b(snooze|postpone|delay)\b/,
    "calendar.delete_item": /\b(delete|remove|erase|cancel)\b/,
    "settings.set_theme": /\b(change|set|switch)\b.*\b(theme|appearance)\b/,
    "settings.set_currency": /\b(change|set|switch)\b.*\bcurrency\b/,
    "settings.set_tax_country": /\b(change|set|switch)\b.*\b(tax country|tax jurisdiction|tax location)\b/,
    "device.request_notification_permission": /\b(enable|allow|turn on)\b.*\b(notification|notifications)\b/,
    "device.refresh_widgets": /\b(refresh|update)\b.*\b(widget|widgets)\b/,
  };
  const pattern = patterns[toolId];
  return pattern ? pattern.test(text) : false;
}

export function inferAgentRoute(args: {
  message?: string;
  hasAttachments?: boolean;
  hasToolResults?: boolean;
}): { route: AgentRoute; confidence: RouteConfidence } {
  if (args.hasAttachments) return { route: "document", confidence: "high" };
  if (args.hasToolResults) return { route: "chat", confidence: "high" };
  const message = (args.message ?? "").trim();
  const text = message.toLowerCase();

  // Mentioning a website in a conceptual question is not a request to create
  // an artifact. Keep explanatory questions on chat; route explicit creation
  // and generation requests to the dedicated builder.
  const conceptualQuestion = /\b(explain|describe|define|difference between|what is|what are|how does|how do|teach me about)\b/.test(text);
  const buildAssetMention = /\b(website|landing page|web page|html|downloadable|download|file generation|bundle|zip file|build an app)\b/.test(text);
  if (buildAssetMention && !conceptualQuestion) return { route: "build", confidence: "high" };
  if (/\b(chart|diagram|graph|visuali[sz]e|plot|flowchart)\b/.test(text)) return { route: "visual", confidence: "high" };
  if (/\b(remind|reminder|schedule|calendar|event|appointment|due date)\b/.test(text)) return { route: "schedule", confidence: "high" };
  if (/\b(plan|financial plans?|financial goals?|savings goals?|milestones?|checklists?|action plan|budget plan|budgeting)\b|\bbudget\b/.test(text)) return { route: "plan", confidence: "high" };
  if (/\b(open|launch|navigate to|go to)\b.*\b(calculator|app|settings|screen)\b/.test(text)
    || /\b(settings|navigate|open app|change (?:my )?(?:default )?(?:theme|currency|tax country)|set (?:my )?(?:default )?(?:theme|currency|tax country)|search my)\b/.test(text)) {
    return { route: "app", confidence: "high" };
  }
  if (/\b(calculate|calculation|compute|recalculate|recalculation|interest|loan|tax|margin|break even|percentage|convert|amortization)\b/.test(text)
    || /(?:₦|\$|€|£)\s?\d|\d+(?:\.\d+)?\s?%/.test(text)) return { route: "calc", confidence: "high" };

  if (/\b(summarize|summarise)\b.*\b(document|file|attachment|pdf|spreadsheet)\b/.test(text)
    || /\b(review|read) this document\b|\bextract from this file\b|\bcompare these documents\b/.test(text)) {
    return { route: "document", confidence: "high" };
  }

  const vagueTask = /\b(help me|i need|i want|can you|please|prepare|design|organize|organise|work out|set up|make me)\b/.test(text);
  if (message.length >= 80 && vagueTask) return { route: "chat", confidence: "low" };
  return { route: "chat", confidence: "high" };
}

export function createAgentRoutePlan(args: {
  route: AgentRoute;
  message?: string;
  availableToolIds: readonly string[];
  availableContextIds?: readonly string[];
  confidence?: RouteConfidence;
}): AgentRoutePlan {
  const message = args.message ?? "";
  const available = new Set(args.availableToolIds.filter(
    (id): id is AndroidToolId => (ANDROID_TOOL_IDS as readonly string[]).includes(id),
  ));
  const availableContextIds = args.availableContextIds ?? [];
  const activations = resolveActiveAgentSkills({
    route: args.route,
    message,
    availableToolIds: [...available],
    availableContextIds: args.availableContextIds ?? [],
  });
  const allowedBySkills = new Set(activations.flatMap(({ skill }) => skill.allowedTools));
  const toolIds = ROUTE_TOOLS[args.route].filter((id) =>
    available.has(id)
      && allowedBySkills.has(id)
      && hasExplicitWriteIntent(message, id),
  );
  const skillIds = activations.map(({ skill }) => skill.id);
  return {
    route: args.route,
    confidence: args.confidence ?? "high",
    skillIds,
    skillVersions: Object.fromEntries(activations.map(({ skill }) => [skill.id, skill.version])),
    skillActivationReasons: Object.fromEntries(activations.map(({ skill, reason }) => [skill.id, reason])),
    deviceAvailableToolIds: [...available],
    authorizedToolIds: [...available].filter((id) => hasExplicitWriteIntent(message, id)),
    availableContextIds: [...availableContextIds],
    toolIds,
    allowedBlockTypes: [
      ...ROUTE_BLOCK_TYPES[args.route].filter((blockType) =>
        blockType === "heading" || blockType === "action_buttons" || activations.length === 0
          || activations.some(({ skill }) => skill.allowedBlocks.includes(blockType)),
      ),
      ...UNIVERSAL_BLOCKS,
    ],
    modelTier: ROUTE_TIER[args.route],
    reasoningEffort: ROUTE_EFFORT[args.route],
    maxOutputTokens: ROUTE_LIMITS[args.route],
    verbosity: args.route === "chat" || args.route === "app" ? "low" : "medium",
  };
}


/** Adds one on-demand skill, intersecting tools with device capabilities and original user intent. */
export function activateAgentSkillInRoutePlan(
  plan: AgentRoutePlan,
  skill: AgentSkillPackage,
  reason = "on_demand_skill_load",
): AgentRoutePlan {
  const available = new Set(plan.deviceAvailableToolIds ?? []);
  const authorized = new Set(plan.authorizedToolIds ?? []);
  const skillTools = skill.allowedTools.filter((id: string): id is AndroidToolId =>
    (ANDROID_TOOL_IDS as readonly string[]).includes(id)
      && available.has(id as AndroidToolId)
      && authorized.has(id as AndroidToolId),
  );
  return {
    ...plan,
    skillIds: [...new Set([...plan.skillIds, skill.id])],
    skillVersions: { ...(plan.skillVersions ?? {}), [skill.id]: skill.version },
    skillActivationReasons: { ...(plan.skillActivationReasons ?? {}), [skill.id]: reason },
    toolIds: [...new Set([...plan.toolIds, ...skillTools])],
    allowedBlockTypes: [...new Set([...plan.allowedBlockTypes, ...skill.allowedBlocks])],
  };
}

export function isAgentRoutePlan(value: unknown): value is AgentRoutePlan {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return VALID_ROUTES.includes(candidate.route as AgentRoute)
    && Array.isArray(candidate.skillIds) && candidate.skillIds.every((id) => typeof id === "string")
    && (candidate.skillVersions === undefined || (typeof candidate.skillVersions === "object" && candidate.skillVersions !== null
      && !Array.isArray(candidate.skillVersions) && Object.values(candidate.skillVersions).every((value) => typeof value === "string")))
    && (candidate.skillActivationReasons === undefined || (typeof candidate.skillActivationReasons === "object" && candidate.skillActivationReasons !== null
      && !Array.isArray(candidate.skillActivationReasons) && Object.values(candidate.skillActivationReasons).every((value) => typeof value === "string")))
    && (candidate.deviceAvailableToolIds === undefined || (Array.isArray(candidate.deviceAvailableToolIds) && candidate.deviceAvailableToolIds.every((id: unknown) => typeof id === "string" && (ANDROID_TOOL_IDS as readonly string[]).includes(id))))
    && (candidate.authorizedToolIds === undefined || (Array.isArray(candidate.authorizedToolIds) && candidate.authorizedToolIds.every((id: unknown) => typeof id === "string" && (ANDROID_TOOL_IDS as readonly string[]).includes(id))))
    && (candidate.availableContextIds === undefined || (Array.isArray(candidate.availableContextIds) && candidate.availableContextIds.every((id: unknown) => typeof id === "string")))
    && Array.isArray(candidate.toolIds) && candidate.toolIds.every(
      (id) => typeof id === "string" && (ANDROID_TOOL_IDS as readonly string[]).includes(id),
    )
    && Array.isArray(candidate.allowedBlockTypes) && candidate.allowedBlockTypes.every((type) => typeof type === "string")
    && ["fast", "main", "build"].includes(String(candidate.modelTier))
    && ["none", "low", "medium"].includes(String(candidate.reasoningEffort))
    && typeof candidate.maxOutputTokens === "number" && Number.isFinite(candidate.maxOutputTokens)
    && ["low", "medium"].includes(String(candidate.verbosity));
}

export const ROUTE_CLASSIFIER_SCHEMA = {
  type: "object",
  properties: {
    route: { type: "string", enum: ["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"] },
  },
  required: ["route"],
  additionalProperties: false,
} as const;

export function parseRouteClassification(value: unknown): AgentRoute | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const route = (value as { route?: unknown }).route;
  return VALID_ROUTES.includes(route as AgentRoute) ? route as AgentRoute : null;
}

export function createRouteResponseSchema<T extends Record<string, any>>(baseSchema: T, route: AgentRoute, allowedBlockTypes?: readonly string[]): T {
  const schema = JSON.parse(JSON.stringify(baseSchema)) as T;
  const variants = (schema as any).properties?.blocks?.items?.anyOf;
  if (!Array.isArray(variants)) throw new Error("AGENT_RESPONSE_SCHEMA_BLOCK_UNION_MISSING");
  const allowed = new Set([...(allowedBlockTypes ?? ROUTE_BLOCK_TYPES[route]), ...UNIVERSAL_BLOCKS]);
  (schema as any).properties.blocks.items.anyOf = variants.filter((variant: any) => {
    const type = variant?.properties?.type?.enum;
    return Array.isArray(type) && typeof type[0] === "string" && allowed.has(type[0]);
  });
  if ((schema as any).properties.blocks.items.anyOf.length === 0) throw new Error(`AGENT_ROUTE_SCHEMA_EMPTY: ${route}`);
  return schema;
}

export function getRouteSchemaSize(schema: unknown): number {
  return JSON.stringify(schema).length;
}

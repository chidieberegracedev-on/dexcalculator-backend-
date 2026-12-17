import {
  ANDROID_TOOL_IDS,
  getToolRiskClass,
  type AndroidToolId,
} from "./agent-tool-catalog.js";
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
  /** Backward-compatible note consumed by the current Agent runtime. */
  skillAvailabilityNote?: string;
}

const UNIVERSAL_BLOCKS = ["partial_result", "error_card"] as const;
const VALID_ROUTES: readonly AgentRoute[] = [
  "chat", "calc", "plan", "schedule", "document", "visual", "build", "app",
];

// Only lightweight native renderers are enabled on the first model call.
// Specialist renderer families are added only after the matching skill is loaded.
const BASE_RENDER_BLOCK_TYPES = [
  "heading", "paragraph", "list", "table", "code", "citation", "copy_card",
] as const;

// Tables are temporarily suspended on calculator requests while response structure is tested.
export function filterAllowedBlockTypesForRoute(route: string, blockTypes: readonly string[]): string[] {
  const excluded = route === "calc" ? new Set(["table"]) : new Set<string>();
  return [...new Set(blockTypes)].filter((type) => !excluded.has(type));
}

const CALC_BASE_RENDER_BLOCK_TYPES = filterAllowedBlockTypesForRoute("calc", BASE_RENDER_BLOCK_TYPES);

export const ROUTE_BLOCK_TYPES: Record<AgentRoute, readonly string[]> = {
  chat: BASE_RENDER_BLOCK_TYPES,
  calc: CALC_BASE_RENDER_BLOCK_TYPES,
  plan: BASE_RENDER_BLOCK_TYPES,
  schedule: BASE_RENDER_BLOCK_TYPES,
  document: BASE_RENDER_BLOCK_TYPES,
  visual: BASE_RENDER_BLOCK_TYPES,
  build: BASE_RENDER_BLOCK_TYPES,
  app: BASE_RENDER_BLOCK_TYPES,
};

const ROUTE_LIMITS: Record<AgentRoute, number> = {
  chat: 6000, calc: 15000, plan: 7000, schedule: 2500,
  document: 8000, visual: 5000, build: 16000, app: 1500,
};
const ROUTE_TIER: Record<AgentRoute, AgentModelTier> = {
  chat: "fast", calc: "fast", plan: "main", schedule: "fast",
  document: "main", visual: "fast", build: "build", app: "fast",
};
const ROUTE_EFFORT: Record<AgentRoute, AgentRoutePlan["reasoningEffort"]> = {
  chat: "low", calc: "low", plan: "medium", schedule: "low",
  document: "low", visual: "low", build: "low", app: "none",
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
  /** Route of the previous run in this thread, so "make it shorter" after a build stays a build. */
  previousRoute?: string | null;
}): { route: AgentRoute; confidence: RouteConfidence } {
  if (args.hasAttachments) return { route: "document", confidence: "high" };
  if (args.hasToolResults) return { route: "chat", confidence: "high" };
  const message = (args.message ?? "").trim();
  const text = message.toLowerCase();

  // Mentioning a website in a conceptual question is not a request to create
  // an artifact. Keep explanatory questions on chat; route explicit creation
  // and generation requests to the dedicated builder.
  const conceptualQuestion = /\b(explain|describe|define|difference between|what is|what are|how does|how do|teach me about)\b/.test(text);
  const explicitPdfCreation = /\b(create|generate|make|produce|prepare|export|build|write)\b.{0,70}\b(pdf|pdf file|pdf guide|pdf report)\b/.test(text)
    || /\b(pdf|pdf file|pdf guide|pdf report)\b.{0,45}\b(create|generate|make|produce|prepare|export)\b/.test(text);
  const buildAssetMention = /\b(website|webpage|web ?page|landing page|one[- ]?pager|html|downloadable|download|file generation|bundle|zip file|build an app|word (?:document|doc|file)|docx|excel|xlsx|spreadsheet file|csv file|markdown file|\.md file|powerpoint|pptx|slide deck)\b/.test(text);
  // An "HTML illustration", info card, pricing card, budget panel or UI mock shown IN the chat is not a website or a
  // file. It must never reach the builder just because the word "html" appears; the illustrations skill renders it inline.
  const inChatIllustration = /\b(illustrations?|illustrate|infographics?|pricing cards?|budget panels?|step cards?|info ?cards?|ui cards?|design cards?|html cards?|card layouts?|mock-?ups?|ui preview|in[- ]chat)\b/.test(text);
  const explicitSiteOrFile = /\b(website|web ?site|web ?page|landing page|one[- ]?pager|downloadable|download|zip|bundle|pdf|docx|xlsx|csv|spreadsheet file|word (?:document|doc|file)|html (?:page|file|site|website)|\.html)\b/.test(text);
  if (inChatIllustration && !explicitSiteOrFile) return { route: "chat", confidence: "high" };
  if ((buildAssetMention || explicitPdfCreation) && !conceptualQuestion) return { route: "build", confidence: "high" };
  // A short follow-up that edits something we just built ("make the page shorter", "try the PDF again").
  // It must point at the artifact and must not be a request for plain text (copy card, post, caption...),
  // otherwise "give me that post again in a copy card" gets dragged into the builder.
  const refersToArtifact = /\b(it|this|the (?:page|site|website|pdf|file|document|doc|design|landing page|download|bundle))\b/.test(text);
  const wantsPlainText = /\b(copy card|copy-card|copyable|post|caption|tweet|email|message|bio|text|draft|summary|summarise|summarize|reply)\b/.test(text);
  const buildFollowUp = args.previousRoute === "build" && text.length <= 140 && (refersToArtifact || text.length <= 40) && !wantsPlainText
    && /\b(make it|change|shorter|longer|one page|two pages|add|remove|redo|again|try again|fix|update|rewrite|improve|where is it)\b/.test(text);
  if (buildFollowUp && !conceptualQuestion) return { route: "build", confidence: "high" };
  if (/\b(chart|diagram|graph|visuali[sz]e|plot|flowchart)\b/.test(text)) return { route: "visual", confidence: "high" };
  if (/\b(remind|reminder|schedule|calendar|event|appointment|due date)\b/.test(text)) return { route: "schedule", confidence: "high" };
  if (/\b(plan|financial plans?|financial goals?|savings goals?|milestones?|checklists?|action plan|budget plan|budgeting)\b|\bbudget\b/.test(text)) return { route: "plan", confidence: "high" };
  if (/\b(open|launch|navigate to|go to)\b.*\b(calculator|app|settings|screen)\b/.test(text)
    || /\b(settings|navigate|open app|change (?:my )?(?:default )?(?:theme|currency|tax country)|set (?:my )?(?:default )?(?:theme|currency|tax country)|search my)\b/.test(text)) {
    return { route: "app", confidence: "high" };
  }
  const currencyConversion = /\b(convert|conversion|exchange rate)\b/.test(text)
    || /\b\d+(?:\.\d+)?\s*(?:usd|ngn|eur|gbp|dollars?|euros?|pounds?|naira)\s+(?:in|to|into)\s+(?:usd|ngn|eur|gbp|dollars?|euros?|pounds?|naira)\b/.test(text);
  if (/\b(calculate|calculation|compute|recalculate|recalculation|interest|loan|tax|margin|break even|percentage|amortization)\b/.test(text)
    || currencyConversion || /(?:₦|\$|€|£)\s?\d|\d+(?:\.\d+)?\s?%/.test(text)) return { route: "calc", confidence: "high" };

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
  /** Kept for API compatibility; route selection is already resolved before plan creation. */
  hasAttachments?: boolean;
}): AgentRoutePlan {
  const message = args.message ?? "";
  const available = new Set(args.availableToolIds.filter(
    (id): id is AndroidToolId => (ANDROID_TOOL_IDS as readonly string[]).includes(id),
  ));
  const availableContextIds = args.availableContextIds ?? [];
  // Do not preload specialist skills or their tool declarations. The model
  // starts with basic renderers and can search/load one exact skill on demand.
  const skillIds: string[] = [];
  const toolIds: AndroidToolId[] = [];
  return {
    route: args.route,
    confidence: args.confidence ?? "high",
    skillIds,
    skillVersions: {},
    skillActivationReasons: {},
    deviceAvailableToolIds: [...available],
    authorizedToolIds: [...available].filter((id) => hasExplicitWriteIntent(message, id)),
    availableContextIds: [...availableContextIds],
    toolIds,
    allowedBlockTypes: [...ROUTE_BLOCK_TYPES[args.route], ...UNIVERSAL_BLOCKS],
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
    allowedBlockTypes: filterAllowedBlockTypesForRoute(
      plan.route,
      [...new Set([...plan.allowedBlockTypes, ...skill.allowedBlocks])],
    ),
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

/**
 * The model, not a keyword list, decides the route and which specialist skills to pre-load.
 * The deterministic route from inferAgentRoute is only a hint and the fallback when the router fails.
 */
/** Greetings and one-line small talk: no reasoning pass and a small output budget are enough. */
export function isSmallTalk(messageRaw: string | undefined): boolean {
  const message = (messageRaw ?? "").trim();
  if (!message) return false;
  const words = message.split(/\s+/).length;
  return words <= 4 && message.length <= 32 && !/[0-9₦$€£%]/.test(message)
    && /^(hi|hey|hello|yo|sup|what'?s ?up|whats ?up|whatsup|how are you|how'?s it going|good (morning|afternoon|evening)|thanks|thank you|ok|okay|cool|nice|lol|bye)\b/i.test(message);
}

/**
 * The separate model "router" call is OFF by default. The assistant sees every communication skill from its first
 * call and discovers the specialist ones itself (agent_skill_search / agent_skill_load), so it no longer needs a
 * second model to guess for it. Set AGENT_MODEL_ROUTER=on to bring the old behaviour back.
 */
export function isModelRouterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.AGENT_MODEL_ROUTER ?? "off").trim().toLowerCase() === "on";
}

export function needsModelRouter(args: {
  message?: string;
  hasAttachments?: boolean;
  hasToolResults?: boolean;
  deterministic: { route: AgentRoute; confidence: RouteConfidence };
}): boolean {
  if (!isModelRouterEnabled()) return false;
  if (args.hasAttachments || args.hasToolResults) return false;
  const message = (args.message ?? "").trim();
  if (!message) return false;
  // Explicit "create a PDF / website / file" requests are decided before the run starts (the builder pipeline).
  if (args.deterministic.route === "build" && args.deterministic.confidence === "high") return false;
  if (isSmallTalk(message)) return false;
  return true;
}

export const ROUTER_SKILL_LIMIT = 3;

export function createRouteClassifierSchema(skillIds: readonly string[]) {
  return {
    type: "object",
    properties: {
      route: { type: "string", enum: ["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"] },
      skills: {
        type: "array",
        maxItems: ROUTER_SKILL_LIMIT,
        items: { type: "string", enum: [...skillIds] },
      },
    },
    required: ["route", "skills"],
    additionalProperties: false,
  } as const;
}

/** Kept for compatibility with existing callers/tests: route-only schema. */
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

export function parseRouteSkills(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const skills = (value as { skills?: unknown }).skills;
  if (!Array.isArray(skills)) return [];
  return [...new Set(skills.filter((item): item is string => typeof item === "string"))].slice(0, ROUTER_SKILL_LIMIT);
}

export function createRouteResponseSchema<T extends Record<string, any>>(baseSchema: T, route: AgentRoute, allowedBlockTypes?: readonly string[]): T {
  const schema = JSON.parse(JSON.stringify(baseSchema)) as T;
  const variants = (schema as any).properties?.blocks?.items?.anyOf;
  if (!Array.isArray(variants)) throw new Error("AGENT_RESPONSE_SCHEMA_BLOCK_UNION_MISSING");
  const allowed = new Set(filterAllowedBlockTypesForRoute(
    route,
    [...(allowedBlockTypes ?? ROUTE_BLOCK_TYPES[route]), ...UNIVERSAL_BLOCKS],
  ));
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


/** Keeps the runtime's bounded retry budget helper available after the routing patch. */
export function getIncompleteRetryConfig(
  outputBudget: number,
  reasoningEffort: AgentRoutePlan["reasoningEffort"],
): { maxOutputTokens: number; reasoningEffort: AgentRoutePlan["reasoningEffort"] } {
  const safeBudget = Number.isFinite(outputBudget) ? Math.max(1024, Math.floor(outputBudget)) : 2500;
  return {
    maxOutputTokens: Math.min(16000, Math.max(safeBudget + 1024, safeBudget * 2)),
    reasoningEffort: reasoningEffort === "medium" ? "low" : reasoningEffort,
  };
}

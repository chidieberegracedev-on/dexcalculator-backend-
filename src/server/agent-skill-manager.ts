import { readYoutubeConfig } from "./agent-youtube-tools.js";
import { AGENT_SKILL_PACKAGES, type AgentSkillPackage } from "./agent-skills.generated.js";
import { activateAgentSkillInRoutePlan, type AgentRoutePlan } from "./agent-routing.js";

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

  // Android may identify the active Money Manager surface through currentRoute.
  // This is a context hint, not a permission: it activates guidance only.
  const currentRoute = typeof context.currentRoute === "string" ? context.currentRoute : "";
  const activeModule = typeof context.activeModule === "string" ? context.activeModule : "";
  if (/(?:money[ _-]?manager|wallet|money[ _-]?overview)/i.test(currentRoute)
    || /^(?:money[ _-]?manager|wallet)$/i.test(activeModule.trim())) {
    result.add("moneyManager");
  }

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
  "youtube": ["youtube-research"], "channel": ["youtube-research"], "subscribers": ["youtube-research"], "thumbnails": ["youtube-research"],
  "research": ["web-research"], "investigate": ["web-research"], "sources": ["web-research"], "news": ["web-research"],
  "illustration": ["illustrations"], "illustrate": ["illustrations"], "svg": ["illustrations"], "infographic": ["illustrations"], "pricing card": ["illustrations"],
  "html card": ["illustrations"], "design card": ["illustrations"], "budget panel": ["illustrations"], "step card": ["illustrations"], "card layout": ["illustrations"], "mockup": ["illustrations"],
};
const PRIMARY_SKILL_BY_ROUTE: Partial<Record<string, string>> = {
  calc: "calculator-workflows",
  visual: "visual-output",
  plan: "financial-planning",
  schedule: "plans-and-scheduling",
  document: "document-analysis",
  app: "app-control",
  build: "artifact-builder",
};

const SEARCH_SYNONYMS: Record<string, string[]> = {
  flowchart: ["diagram", "visualize"], process: ["diagram"], workflow: ["diagram"], pipeline: ["diagram"],
  architecture: ["diagram"], mindmap: ["diagram"], graph: ["chart"], plot: ["chart"], trend: ["chart"],
  projection: ["chart"], visual: ["chart", "diagram"], visualization: ["chart", "diagram"],
  mortgage: ["calculate", "loan"], interest: ["calculate"], compound: ["calculate", "interest"],
  convert: ["calculate"], conversion: ["calculate"], currency: ["calculate", "change currency"],
  percentage: ["calculate"], percent: ["calculate"], salary: ["calculate", "tax"], roi: ["calculate"],
  discount: ["calculate"], breakeven: ["break even", "calculate"],
  goal: ["savings goal", "financial plan"], budget: ["budget plan", "financial plan"],
  savings: ["savings goal"], milestone: ["milestone", "financial plan"],
  reminder: ["reminder", "schedule"], appointment: ["appointment", "calendar"], deadline: ["due date"],
  email: ["draft", "email"], message: ["draft", "write a message"], letter: ["draft"], caption: ["draft", "social post"],
  post: ["social post", "draft"], cook: ["recipe"], meal: ["meal", "recipe"], dish: ["recipe"],
  directions: ["map"], places: ["map", "locations"], photos: ["images"], pictures: ["images"],
  score: ["scores", "sports"], match: ["scores", "sports"], vote: ["election"],
  word: ["downloadable file", "pdf"], docx: ["downloadable file", "pdf"], excel: ["downloadable file"],
  xlsx: ["downloadable file"], csv: ["downloadable file"], markdown: ["downloadable file"],
  slides: ["downloadable file"], pptx: ["downloadable file"], webpage: ["website", "landing page"],
  site: ["website", "landing page"], zip: ["bundle", "zip"],
  summary: ["summarize"], analyse: ["summarize", "extract"], analyze: ["summarize", "extract"],
  theme: ["change theme", "settings"], navigate: ["navigate", "settings"],
};

/** Search is metadata-only. Full instructions are returned only after an exact load. */
export function searchAgentSkills(query: string, limit = 3, currentRoute?: string): AgentSkillSearchResult[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const baseTerms = [...new Set(normalized.split(/[^a-z0-9_.-]+/).filter((term) => term.length > 1 && term !== "my"))];
  if (!baseTerms.length) return [];
  // Models describe needs in their own words (flowchart, plot, mortgage). Expand them to the
  // words used in skill triggers so a broad query still finds the right skill.
  const terms = [...new Set(baseTerms.flatMap((term) => [term, ...(SEARCH_SYNONYMS[term] ?? [])]))];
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


const ROUTE_PRIMARY_SKILL: Record<string, string> = {
  calc: "calculator-workflows",
  visual: "visual-output",
  plan: "financial-planning",
  schedule: "plans-and-scheduling",
  document: "document-analysis",
  app: "app-control",
};
const MAX_AUTO_SKILLS = 4;

function triggerMatches(message: string, trigger: string): boolean {
  const value = trigger.trim().toLowerCase();
  if (!value) return false;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:s|es)?(?:$|[^a-z0-9])`, "i").test(message);
}

/**
 * Chooses the specialist skills to switch on before the model answers. A route that the router
 * has already identified (calc, visual, plan, schedule, document, app) always gets its own skill
 * when the device can support it. Chat only gets a skill when the message contains one of its
 * trigger words. The build route loads artifact-builder in its own pipeline.
 */
export function selectRouteSkills(args: {
  route: string;
  message?: string;
  availableToolIds: readonly string[];
  availableContextIds: readonly string[];
}): Array<{ skill: AgentSkillPackage; reason: string }> {
  if (args.route === "build") return [];
  const message = (args.message ?? "").toLowerCase();
  const tools = new Set(args.availableToolIds);
  const context = new Set(args.availableContextIds);
  const ready = (skill: AgentSkillPackage) => skill.requiresTools.every((id) => tools.has(id))
    && skill.requiresContext.every((id) => context.has(id));

  const picked: Array<{ skill: AgentSkillPackage; reason: string }> = [];
  const primary = ROUTE_PRIMARY_SKILL[args.route] ? getAgentSkillPackage(ROUTE_PRIMARY_SKILL[args.route]) : undefined;
  if (primary && ready(primary)) picked.push({ skill: primary, reason: `auto_route:${args.route}` });

  for (const skill of AGENT_SKILL_PACKAGES) {
    if (picked.some((item) => item.skill.id === skill.id)) continue;
    if (skill.id === "artifact-builder" || !skill.routes.includes(args.route) || !ready(skill)) continue;
    if (skill.id === "money-coach" && context.has("moneyManager")) {
      picked.push({ skill, reason: "money_manager_context" });
      continue;
    }
    const trigger = skill.triggers.find((value) => triggerMatches(message, value));
    if (trigger) picked.push({ skill, reason: `auto_trigger:${trigger}` });
  }
  return picked.slice(0, MAX_AUTO_SKILLS);
}

export function autoActivateRouteSkills(
  plan: AgentRoutePlan,
  args: { message?: string; availableToolIds: readonly string[]; availableContextIds: readonly string[] },
): AgentRoutePlan {
  return selectRouteSkills({ route: plan.route, ...args }).reduce(
    (current, { skill, reason }) => activateAgentSkillInRoutePlan(current, skill, reason),
    plan,
  );
}

/** Compact, always-current brief for the model router: every route and every skill with when to use it. */
export function buildRouterInstructions(): string {
  const skills = AGENT_SKILL_PACKAGES
    .filter((skill) => skill.id !== "artifact-builder")
    .map((skill) => `- ${skill.id} (routes: ${skill.routes.join("/")}): ${skill.description}`);
  return [
    "You are the DexCalc request router. Read the user's message (and the hints) and decide how the assistant should handle it. Do not answer the user.",
    "Choose exactly one route: chat (conversation, general knowledge, writing text the user will post or send, advice); calc (a number to compute: loans, tax, interest, margins, conversion); plan (goals, financial plans, checklists, budgets); schedule (reminders, calendar, due dates); document (analysing an attached file); visual (a chart or diagram); build (ONLY when the user asks for a website, web page, PDF, document or downloadable file; an HTML illustration, info card, pricing card, budget panel or UI mock shown in the chat is NOT build); app (navigate DexCalc or change its settings).",
    "Then list up to two skills to switch on BEFORE the assistant answers, so it never has to search for them. Choose a skill only when its cards would clearly improve the answer; use an empty list for plain conversation.",
    "Skills (a skill only works on the routes listed for it):",
    ...skills,
    "Research and media: any request to research, investigate, analyse or compare using current information, or that needs sources, is web-research. Anything about a YouTube channel, video, subscribers or views is youtube-research together with web-research. A list or explanation that would be clearer with pictures beside each point (topics, products, places, body parts, channels) is web-research. A picture, infographic, pricing card, budget panel or step card inside the chat is illustrations (never build, unless the user asks for a website or file).",
    "Rules: a request for text the user will post, send or paste (LinkedIn post, caption, email, message, bio) is route chat with native-content. A request to repeat or tweak earlier text in a different card is chat, not build. 'Previous route' is only context, never a reason to repeat it.",
  ].join("\n");
}

/** Activates skills chosen by the router, honouring route, device tools and context. */
export function selectModelChosenSkills(args: {
  route: string;
  skillIds: readonly string[];
  availableToolIds: readonly string[];
  availableContextIds: readonly string[];
}): Array<{ skill: AgentSkillPackage; reason: string }> {
  const tools = new Set(args.availableToolIds);
  const context = new Set(args.availableContextIds);
  const picked: Array<{ skill: AgentSkillPackage; reason: string }> = [];
  for (const id of args.skillIds) {
    const skill = getAgentSkillPackage(id);
    if (!skill || skill.id === "artifact-builder" || !skill.routes.includes(args.route)) continue;
    if (!skill.requiresTools.every((toolId) => tools.has(toolId))) continue;
    if (!skill.requiresContext.every((ctx) => context.has(ctx))) continue;
    picked.push({ skill, reason: `router_selected:${args.route}` });
  }
  return picked.slice(0, 2);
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


/**
 * Communication skills that are part of every ordinary conversation. Their response blocks (pictures, SVG, HTML cards,
 * charts, diagrams, drafts, images, citations) and guidance are active from the very first model call, so the
 * assistant can choose the best form straight away instead of discovering it after an extra round trip. They are
 * guidance only: no phone tools are enabled by them.
 *
 * Deliberately NOT here (found with agent_skill_search / agent_skill_load when a request needs them): app-control,
 * calculator-workflows, document-analysis, financial-planning, plans-and-scheduling, artifact-builder.
 */
export const ALWAYS_ON_SKILL_IDS = [
  "native-content", "visual-output", "illustrations", "web-research", "youtube-research",
] as const;
export const ALWAYS_ON_ROUTES: ReadonlySet<string> = new Set(["chat", "calc", "plan", "document", "visual"]);

export function applyAlwaysOnSkills(
  plan: AgentRoutePlan,
  env: Record<string, string | undefined> = process.env,
): AgentRoutePlan {
  if (!ALWAYS_ON_ROUTES.has(plan.route) || (env.AGENT_ALWAYS_ON_SKILLS ?? "on").trim().toLowerCase() === "off") return plan;
  let next = plan;
  for (const id of ALWAYS_ON_SKILL_IDS) {
    if (next.skillIds.includes(id)) continue;
    if (id === "youtube-research" && !readYoutubeConfig(env)) continue;
    const skill = getAgentSkillPackage(id);
    if (!skill) continue;
    const toolsBefore = next.toolIds;
    next = { ...activateAgentSkillInRoutePlan(next, skill, "always_on"), toolIds: toolsBefore };
  }
  return next;
}

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const root = process.cwd();
const skillsRoot = resolve(root, "skills");
const outputPath = resolve(root, "src/server/agent-skills.generated.ts");
const requiredFields = [
  "id", "name", "version", "description", "routes", "triggers",
  "requires_tools", "requires_context", "allowed_tools", "allowed_blocks",
  "prompt_modules", "token_budget",
];
const allowedRoutes = new Set(["chat", "calc", "plan", "schedule", "document", "visual", "build", "app"]);

function parseList(value, field) {
  if (!value.startsWith("[") || !value.endsWith("]")) {
    throw new Error(`Expected an inline list for ${field}`);
  }
  const inner = value.slice(1, -1).trim();
  return inner ? inner.split(",").map((item) => item.trim()).filter(Boolean) : [];
}

function parseSkill(filePath) {
  const source = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) throw new Error(`Missing front matter in ${filePath}`);
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const separator = line.indexOf(":");
    if (separator < 1) throw new Error(`Invalid front matter line in ${filePath}: ${line}`);
    const key = line.slice(0, separator).trim();
    const raw = line.slice(separator + 1).trim();
    if (!requiredFields.includes(key) || Object.hasOwn(fields, key)) {
      throw new Error(`Unknown or duplicate field ${key} in ${filePath}`);
    }
    fields[key] = key === "token_budget" ? Number(raw)
      : ["routes", "triggers", "requires_tools", "requires_context", "allowed_tools", "allowed_blocks", "prompt_modules"].includes(key)
        ? parseList(raw, key)
        : raw;
  }
  for (const key of requiredFields) {
    if (!Object.hasOwn(fields, key)) throw new Error(`Missing ${key} in ${filePath}`);
  }
  const id = basename(filePath.slice(0, filePath.lastIndexOf("/")));
  if (fields.id !== id) throw new Error(`Skill id must match its directory: ${filePath}`);
  if (!fields.name || !fields.version || !fields.description) throw new Error(`Missing skill identity in ${filePath}`);
  if (!Number.isInteger(fields.token_budget) || fields.token_budget < 100 || fields.token_budget > 1500) {
    throw new Error(`Invalid token_budget in ${filePath}`);
  }
  if (!fields.routes.length || fields.routes.some((route) => !allowedRoutes.has(route))) {
    throw new Error(`Invalid routes in ${filePath}`);
  }
  const instructions = match[2].trim();
  if (!instructions) throw new Error(`Empty skill instructions in ${filePath}`);
  return {
    id: fields.id,
    kind: "capability",
    name: fields.name,
    version: fields.version,
    description: fields.description,
    routes: fields.routes,
    triggers: fields.triggers,
    requiresTools: fields.requires_tools,
    requiresContext: fields.requires_context,
    allowedTools: fields.allowed_tools,
    allowedBlocks: fields.allowed_blocks,
    promptModules: fields.prompt_modules,
    tokenBudget: fields.token_budget,
    instructions,
  };
}

const directories = readdirSync(skillsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const packages = directories.map((directory) => parseSkill(join(skillsRoot, directory, "skill.md")));
const ids = packages.map((skill) => skill.id);
if (new Set(ids).size !== ids.length) throw new Error("Duplicate skill id detected");
if (packages.length < 7) throw new Error("The Agent Skill Manager requires at least seven skill packages");

const generated = [
  "// Generated from skills/{skill-id}/skill.md by scripts/generate-agent-skills.mjs. Do not edit by hand.",
  "export interface AgentSkillPackage {",
  "  id: string; kind: \"capability\" | \"knowledge\"; name: string; version: string; description: string;",
  "  routes: string[]; triggers: string[]; requiresTools: string[]; requiresContext: string[];",
  "  allowedTools: string[]; allowedBlocks: string[]; promptModules: string[];",
  "  tokenBudget: number; instructions: string;",
  "}",
  "",
  `export const AGENT_SKILL_PACKAGES: AgentSkillPackage[] = ${JSON.stringify(packages, null, 2)};`,
  "",
].join("\n");
writeFileSync(outputPath, generated, "utf8");
process.stdout.write(`Generated ${packages.length} Agent skill packages.\n`);

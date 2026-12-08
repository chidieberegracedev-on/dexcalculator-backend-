import { getAgentSkillPackage } from "./agent-skill-manager.js";

type Payload = Record<string, unknown>;

const ROUTE_EXPLANATIONS: Record<string, string> = {
  chat: "This is a conversation or writing request, so I'll answer directly in my own words.",
  calc: "This involves a calculation, so I'll use DexCalc's calculators instead of guessing numbers.",
  plan: "You're asking for a plan or goal, so I'll structure it into clear steps you can follow.",
  schedule: "This is about reminders or dates, so I'll prepare a schedule you can review before anything is saved.",
  document: "You shared a file, so I'll read it carefully and keep what I say tied to what it contains.",
  visual: "This works best as a chart or diagram, so I'll build one from the real data.",
  build: "You asked me to create something you can keep, so I'm using the build workflow: plan first, then write each file.",
  app: "This is about the app itself, so I'll prepare the in-app action for you to confirm.",
};

const SERVER_TOOL_EXPLANATIONS: Record<string, string> = {
  agent_skill_search: "Checking which specialist skill fits this request.",
  agent_skill_load: "Loading the instructions for that specialist skill.",
  agent_library_search: "Searching your uploaded and generated files.",
  agent_library_get: "Opening the file I found.",
  agent_library_read: "Reading the relevant part of the file.",
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function skillName(skillId: string | null): string | null {
  if (!skillId) return null;
  return getAgentSkillPackage(skillId)?.name ?? skillId.replace(/[-_]+/g, " ");
}

/**
 * A short plain-language explanation of a real pipeline step (what the server is doing and why).
 * It only describes decisions the backend actually made; it never claims model reasoning.
 */
export function describeEventDetail(eventType: string, payload: Payload): string | null {
  if (text(payload.detail)) return text(payload.detail);
  switch (eventType) {
    case "route_selected": {
      const route = text(payload.route);
      const base = route ? ROUTE_EXPLANATIONS[route] ?? null : null;
      const skills = Array.isArray(payload.skills) ? payload.skills.filter((v): v is string => typeof v === "string") : [];
      const names = skills.map(skillName).filter((v): v is string => Boolean(v));
      if (!base) return names.length ? `Switched on ${names.join(" and ")}.` : null;
      return names.length ? `${base} I switched on ${names.join(" and ")} so the right cards are ready.` : base;
    }
    case "skill_activated":
    case "skill_loaded": {
      const id = text(payload.skillId);
      const skill = id ? getAgentSkillPackage(id) : undefined;
      return skill ? `${skill.name}: ${skill.description}` : null;
    }
    case "server_tool_started":
    case "server_tool_completed": {
      const name = text(payload.toolName);
      return name ? SERVER_TOOL_EXPLANATIONS[name] ?? null : null;
    }
    case "tool_started":
    case "tool_completed":
      return "Using a DexCalc tool on your device so the result comes from the app, not from a guess.";
    case "build_plan_started":
      return "Deciding which files the project needs and how they fit together.";
    case "build_plan_completed":
      return "The plan is ready. Next I write each file in order.";
    case "build_file_started": {
      const file = text(payload.fileName) ?? text(payload.path);
      return file ? `Writing ${file}.` : "Writing the next file.";
    }
    case "build_file_completed": {
      const file = text(payload.fileName) ?? text(payload.path);
      return file ? `Finished ${file}.` : "Finished the file.";
    }
    case "block.completed": {
      const block = text(payload.blockType);
      return block ? `Prepared the ${block.replace(/_/g, " ")} section.` : "Prepared a section of the answer.";
    }
    case "planning":
      return text(payload.label) === "Planning your request"
        ? "Reading your message and deciding the best way to help."
        : null;
    case "completed":
      return "Checked the answer against the app's formats and delivered it.";
    default:
      return null;
  }
}

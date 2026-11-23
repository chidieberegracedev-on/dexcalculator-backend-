import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyRequestUser, sendAuthError } from "../../../src/server/auth.js";

const SKILLS = [
  {
    id: "calculator-workflows",
    name: "Calculator Workflows",
    description: "Choose and run the app's existing calculators, explain results, and prepare saved-calculation actions.",
    version: "0.2.0",
    triggers: ["calculate", "how much", "interest", "loan", "tax", "margin", "break even"],
    requiresTools: ["calc.list", "calc.get_schema", "calc.run"],
    requiresContext: ["availableCalculatorIds"],
    supportedTools: ["calc.list", "calc.get_schema", "calc.run", "calc.save", "calc.attach_to_plan"],
    allowedBlocks: ["paragraph", "calculation_card", "metrics", "chart", "table", "interactive_calculator"],
    tokenBudget: 500,
  },
  {
    id: "financial-planning",
    name: "Financial Planning",
    description: "Turn a user's financial target into a structured plan using the app's available plan and calculation tools.",
    version: "0.2.0",
    triggers: ["financial plan", "savings goal", "milestone", "checklist", "action plan"],
    requiresTools: ["plan.list", "plan.get_detail", "plan.create"],
    requiresContext: ["availableToolIds", "defaultCurrency"],
    supportedTools: ["plan.list", "plan.get_detail", "plan.create", "plan.rename", "plan.add_note", "plan.add_checklist", "plan.add_checklist_item", "plan.toggle_checklist_item", "plan.add_task", "plan.toggle_task", "plan.add_metric", "plan.archive", "plan.delete"],
    allowedBlocks: ["paragraph", "plan_preview", "checklist", "metrics"],
    tokenBudget: 700,
  },
  {
    id: "plans-and-scheduling",
    name: "Plans and Scheduling",
    description: "Work with plans, checklists, tasks, reminders, calendar events, and financial dates through approved device tools.",
    version: "0.2.0",
    triggers: ["reminder", "schedule", "calendar", "appointment", "due date"],
    requiresTools: ["calendar.list_upcoming", "calendar.search"],
    requiresContext: ["timezone"],
    supportedTools: ["calendar.list_upcoming", "calendar.search", "calendar.get_detail", "calendar.create_task", "calendar.create_reminder", "calendar.create_event", "calendar.create_financial_date", "calendar.update_schedule", "calendar.complete_item", "calendar.snooze_reminder", "calendar.delete_item"],
    allowedBlocks: ["paragraph", "schedule_preview"],
    tokenBudget: 500,
  },
  {
    id: "document-analysis",
    name: "Document Analysis",
    description: "Summarize uploaded documents, extract figures and dates, and compare supplied files without inventing missing details.",
    version: "0.1.0",
    triggers: ["summarize", "summarise", "extract", "compare documents", "review this file"],
    requiresTools: [],
    requiresContext: ["attachmentManifest"],
    supportedTools: [],
    allowedBlocks: ["paragraph", "document_summary", "table", "list"],
    tokenBudget: 700,
  },
  {
    id: "visual-output",
    name: "Visual Output",
    description: "Choose charts, diagrams and tables that make user-provided or calculated information easier to understand.",
    version: "0.1.0",
    triggers: ["chart", "diagram", "graph", "visualize", "visualise", "flowchart"],
    requiresTools: [],
    requiresContext: ["numericData"],
    supportedTools: ["calc.list", "calc.get_schema", "calc.run", "history.search", "saved.search", "saved.get_detail"],
    allowedBlocks: ["paragraph", "chart", "diagram", "table"],
    tokenBudget: 600,
  },
  {
    id: "artifact-builder",
    name: "Artifact Builder",
    description: "Create private websites, downloadable files and multi-file bundles for later preview or download.",
    version: "0.1.0",
    triggers: ["website", "landing page", "html", "downloadable file", "bundle", "zip"],
    requiresTools: [],
    requiresContext: [],
    supportedTools: [],
    allowedBlocks: ["paragraph", "website", "download", "bundle"],
    tokenBudget: 900,
  },
  {
    id: "app-control",
    name: "App Control",
    description: "Navigate DexCalc, open calculators, search app data and update supported settings through Android tools.",
    version: "0.1.0",
    triggers: ["open calculator", "navigate", "settings", "change currency", "change theme"],
    requiresTools: ["app.navigate", "app.get_capabilities"],
    requiresContext: ["availableToolIds"],
    supportedTools: ["app.navigate", "app.open_calculator", "app.search", "app.open_item", "app.get_capabilities", "settings.get", "settings.set_theme", "settings.set_currency", "settings.set_tax_country"],
    allowedBlocks: ["paragraph", "options"],
    tokenBudget: 400,
  },
];

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({
      ok: false,
      error: { code: "METHOD_NOT_ALLOWED", message: "Use GET." },
    });
    return;
  }

  const auth = await verifyRequestUser(req);
  if (!auth.ok) {
    sendAuthError(res, auth);
    return;
  }

  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({ ok: true, skills: SKILLS });
}

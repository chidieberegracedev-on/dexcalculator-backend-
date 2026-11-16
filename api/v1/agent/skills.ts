import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyRequestUser, sendAuthError } from "../../../src/server/auth.js";

const SKILLS = [
  {
    id: "calculator-workflows",
    name: "Calculator Workflows",
    description: "Choose and run the app's existing calculators, explain results, and prepare saved-calculation actions.",
    version: "0.1.0",
    supportedTools: ["calc.list", "calc.get_schema", "calc.run", "calc.save", "calc.attach_to_plan"],
  },
  {
    id: "financial-planning",
    name: "Financial Planning",
    description: "Turn a user's financial target into a structured plan using the app's available plan and calculation tools.",
    version: "0.1.0",
    supportedTools: ["plan.list", "plan.get_detail", "plan.create", "plan.rename", "plan.add_note", "plan.add_checklist", "plan.add_checklist_item", "plan.toggle_checklist_item", "plan.add_task", "plan.toggle_task", "plan.add_metric", "plan.archive", "plan.delete"],
  },
  {
    id: "plans-and-scheduling",
    name: "Plans and Scheduling",
    description: "Work with plans, checklists, tasks, reminders, calendar events, and financial dates through approved device tools.",
    version: "0.1.0",
    supportedTools: ["calendar.list_upcoming", "calendar.search", "calendar.get_detail", "calendar.create_task", "calendar.create_reminder", "calendar.create_event", "calendar.create_financial_date", "calendar.update_schedule", "calendar.complete_item", "calendar.snooze_reminder", "calendar.delete_item"],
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

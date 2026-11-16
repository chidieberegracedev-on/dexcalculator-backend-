import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyRequestUser, sendAuthError } from "../../../../src/server/auth.js";

const SKILLS = [
  {
    id: "calculator-workflows",
    name: "Calculator Workflows",
    description: "Choose and run the app's existing calculators, explain results, and prepare saved-calculation actions.",
    version: "0.1.0",
  },
  {
    id: "financial-planning",
    name: "Financial Planning",
    description: "Turn a user's financial target into a structured plan using the app's available plan and calculation tools.",
    version: "0.1.0",
  },
  {
    id: "plans-and-scheduling",
    name: "Plans and Scheduling",
    description: "Work with plans, checklists, tasks, reminders, calendar events, and financial dates through approved device tools.",
    version: "0.1.0",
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

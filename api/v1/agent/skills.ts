import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyRequestUser, sendAuthError } from "../../../src/server/auth.js";
import { getAgentSkillRegistry } from "../../../src/server/agent-skill-manager.js";
import { isAgentV2EnabledForUser } from "../../../src/server/config.js";
import { ANDROID_TOOL_ARGUMENT_SCHEMA_COUNT, ANDROID_TOOL_SCHEMA_DYNAMIC_ENUM_KEYS, getAndroidToolArgumentSchemas } from "../../../src/server/agent-tool-arguments.js";

function readQueryList(value: string | string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const parts = Array.isArray(value) ? value : [value];
  return parts.flatMap((part) => part.split(","))
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 100);
}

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

  const availableToolIds = readQueryList(req.query.availableToolIds);
  const availableContextIds = readQueryList(req.query.availableContextIds);
  const skills = getAgentSkillRegistry({ availableToolIds, availableContextIds });
  const toolContext = {
    availableCalculatorIds: readQueryList(req.query.availableCalculatorIds) ?? [],
    supportedRoutes: readQueryList(req.query.supportedRoutes) ?? [],
    supportedPlanTypes: readQueryList(req.query.supportedPlanTypes) ?? [],
    supportedScheduleTypes: readQueryList(req.query.supportedScheduleTypes) ?? [],
    supportedCurrencyCodes: readQueryList(req.query.supportedCurrencyCodes) ?? [],
    supportedTaxCountries: readQueryList(req.query.supportedTaxCountries) ?? [],
    supportedTaxCountryCodes: readQueryList(req.query.supportedTaxCountryCodes) ?? [],
  };

  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({
    ok: true,
    agentV2Enabled: isAgentV2EnabledForUser(auth.user.id),
    registryVersion: "2",
    skills,
    toolArgumentSchemas: {
      status: "ready",
      toolCount: ANDROID_TOOL_ARGUMENT_SCHEMA_COUNT,
      dynamicEnumContextKeys: ANDROID_TOOL_SCHEMA_DYNAMIC_ENUM_KEYS,
      schemas: getAndroidToolArgumentSchemas(toolContext),
    },
  });
}

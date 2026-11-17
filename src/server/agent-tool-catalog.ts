/**
 * Canonical server-side ceiling for DexCalc Android tool IDs.
 *
 * The supplied Android registry labels the inventory as 36 tools, but its six
 * tables enumerate 50 distinct IDs. Keep this canonical union as the server
 * ceiling; each Android run narrows it using clientContext.availableToolIds.
 * The Android AgentLocalToolRegistry remains the final execution authority.
 */
export const ANDROID_TOOL_IDS = [
  "app.navigate",
  "app.open_calculator",
  "app.search",
  "app.open_item",
  "app.get_capabilities",
  "calc.list",
  "calc.get_schema",
  "calc.run",
  "calc.save",
  "calc.attach_to_plan",
  "plan.list",
  "plan.get_detail",
  "plan.create",
  "plan.rename",
  "plan.add_note",
  "plan.add_checklist",
  "plan.add_checklist_item",
  "plan.toggle_checklist_item",
  "plan.add_task",
  "plan.toggle_task",
  "plan.add_metric",
  "plan.archive",
  "plan.delete",
  "history.search",
  "saved.search",
  "saved.get_detail",
  "saved.recalculate",
  "saved.rename",
  "saved.duplicate",
  "saved.format_share_text",
  "saved.delete",
  "history.delete",
  "calendar.list_upcoming",
  "calendar.search",
  "calendar.get_detail",
  "calendar.create_task",
  "calendar.create_reminder",
  "calendar.create_event",
  "calendar.create_financial_date",
  "calendar.update_schedule",
  "calendar.complete_item",
  "calendar.snooze_reminder",
  "calendar.delete_item",
  "settings.get",
  "settings.set_theme",
  "settings.set_currency",
  "settings.set_tax_country",
  "device.get_notification_status",
  "device.request_notification_permission",
  "device.refresh_widgets",
] as const;

export type AndroidToolId = (typeof ANDROID_TOOL_IDS)[number];

export const DESTRUCTIVE_TOOL_IDS = new Set<AndroidToolId>([
  "plan.delete",
  "saved.delete",
  "history.delete",
  "calendar.delete_item",
]);

export const TOOL_CALL_NAME = "run_android_action";

export const ANDROID_TOOL_DECLARATION = {
  type: "function",
  name: TOOL_CALL_NAME,
  description:
    "Request one action from the DexCalc Android app. This function does not execute the action on the server. The Android app validates the tool ID and its exact arguments, applies its permission and approval rules, executes existing local code, then returns the real result.",
  parameters: {
    type: "object",
    properties: {
      tool_id: {
        type: "string",
        enum: [...ANDROID_TOOL_IDS],
        description: "An exact allowlisted DexCalc Android tool ID.",
      },
      arguments: {
        type: "object",
        description:
          "Arguments for the selected tool. Never invent identifiers or parameters; use only fields supported by the selected tool.",
      },
    },
    required: ["tool_id", "arguments"],
  },
} as const;

/** Restrict the model's tool enum to the capabilities advertised by this device. */
export function createAndroidToolDeclaration(availableToolIds: readonly AndroidToolId[]) {
  return {
    ...ANDROID_TOOL_DECLARATION,
    strict: false,
    parameters: {
      ...ANDROID_TOOL_DECLARATION.parameters,
      properties: {
        ...ANDROID_TOOL_DECLARATION.parameters.properties,
        tool_id: {
          ...ANDROID_TOOL_DECLARATION.parameters.properties.tool_id,
          enum: [...availableToolIds],
        },
      },
    },
  };
}


const REVERSIBLE_TOOL_IDS = new Set<AndroidToolId>([
  "calc.save",
  "calc.attach_to_plan",
  "plan.create",
  "plan.rename",
  "plan.add_note",
  "plan.add_checklist",
  "plan.add_checklist_item",
  "plan.toggle_checklist_item",
  "plan.add_task",
  "plan.toggle_task",
  "plan.add_metric",
  "plan.archive",
  "saved.recalculate",
  "saved.rename",
  "saved.duplicate",
  "calendar.create_task",
  "calendar.create_reminder",
  "calendar.create_event",
  "calendar.create_financial_date",
  "calendar.update_schedule",
  "calendar.complete_item",
  "calendar.snooze_reminder",
  "settings.set_theme",
  "settings.set_currency",
  "settings.set_tax_country",
  "device.request_notification_permission",
]);

export function getToolRiskClass(toolId: AndroidToolId): "READ_ONLY" | "REVERSIBLE_WRITE" | "DESTRUCTIVE_OR_SENSITIVE" {
  if (DESTRUCTIVE_TOOL_IDS.has(toolId)) return "DESTRUCTIVE_OR_SENSITIVE";
  if (REVERSIBLE_TOOL_IDS.has(toolId)) return "REVERSIBLE_WRITE";
  return "READ_ONLY";
}

/**
 * Android AgentLocalToolRegistry server-side validation mirror.
 * Generated from the supplied Android registry source on 2026-11-24.
 * Android remains the final authority for local execution and permissions.
 */
import { ANDROID_TOOL_IDS, getToolRiskClass, type AndroidToolId } from "./agent-tool-catalog.js";

type JsonRecord = Record<string, unknown>;
type DynamicEnum = { dynamic: string };
type ParameterContract = {
  name: string;
  type: "string" | "number" | "integer" | "boolean" | "array" | "object";
  required: boolean;
  description: string;
  minimum?: number;
  maximum?: number;
  enum?: string[] | DynamicEnum;
  additionalProperties?: boolean;
  items?: { type: string };
};
type ToolContract = {
  riskClassification: "READ_ONLY" | "REVERSIBLE_WRITE" | "DESTRUCTIVE_OR_SENSITIVE";
  parameters: ParameterContract[];
};

const TOOL_CONTRACTS = {
  "app.navigate": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "route",
        "type": "string",
        "required": true,
        "description": "Target navigation route.",
        "enum": {
          "dynamic": "supportedRoutes"
        }
      }
    ]
  },
  "app.open_calculator": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "calculatorId",
        "type": "string",
        "required": true,
        "description": "Canonical calculator key.",
        "enum": {
          "dynamic": "availableCalculatorIds"
        }
      },
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": false,
        "description": "Optional SavedCalculation ID to pre-populate inputs.",
        "minimum": 1
      }
    ]
  },
  "app.search": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "query",
        "type": "string",
        "required": true,
        "description": "Non-empty search query string."
      },
      {
        "name": "limit",
        "type": "integer",
        "required": false,
        "description": "Maximum items per category (1 to 50).",
        "minimum": 1,
        "maximum": 50
      }
    ]
  },
  "app.open_item": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "itemType",
        "type": "string",
        "required": true,
        "description": "Domain entity type to open.",
        "enum": [
          "PLAN",
          "SAVED_CALCULATION",
          "SCHEDULE"
        ]
      },
      {
        "name": "itemId",
        "type": "string",
        "required": true,
        "description": "ID of the plan, saved calculation, or schedule entry."
      }
    ]
  },
  "app.get_capabilities": {
    "riskClassification": "READ_ONLY",
    "parameters": []
  },
  "calc.list": {
    "riskClassification": "READ_ONLY",
    "parameters": []
  },
  "calc.get_schema": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "calculatorId",
        "type": "string",
        "required": true,
        "description": "Calculator key.",
        "enum": {
          "dynamic": "availableCalculatorIds"
        }
      }
    ]
  },
  "calc.run": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "calculatorId",
        "type": "string",
        "required": true,
        "description": "One of CURRENCY, SALARY, TAX, COMPOUND, MORTGAGE, LOAN, MARGIN, ROI, BREAKEVEN, DISCOUNT, PERCENTAGE.",
        "enum": {
          "dynamic": "availableCalculatorIds"
        }
      },
      {
        "name": "inputs",
        "type": "object",
        "required": true,
        "description": "Calculator-specific numeric/string input map.",
        "additionalProperties": true
      },
      {
        "name": "recordInHistory",
        "type": "boolean",
        "required": false,
        "description": "Whether to persist this calculation in CalculationHistoryDao (default true)."
      }
    ]
  },
  "calc.save": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "User-friendly title for the saved calculation."
      },
      {
        "name": "calculatorId",
        "type": "string",
        "required": true,
        "description": "Calculator key.",
        "enum": {
          "dynamic": "availableCalculatorIds"
        }
      },
      {
        "name": "inputs",
        "type": "object",
        "required": true,
        "description": "Calculator input parameters.",
        "additionalProperties": true
      },
      {
        "name": "currencyContext",
        "type": "string",
        "required": false,
        "description": "ISO currency code or symbol (e.g., USD)."
      }
    ]
  },
  "calc.attach_to_plan": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID to attach.",
        "minimum": 1
      }
    ]
  },
  "plan.list": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "status",
        "type": "string",
        "required": false,
        "description": "Optional filter: ACTIVE, ARCHIVED, or ALL.",
        "enum": [
          "ACTIVE",
          "ARCHIVED",
          "ALL"
        ]
      }
    ]
  },
  "plan.get_detail": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      }
    ]
  },
  "plan.create": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Plan title."
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Optional plan summary or goal description."
      },
      {
        "name": "type",
        "type": "string",
        "required": false,
        "description": "Plan type.",
        "enum": {
          "dynamic": "supportedPlanTypes"
        }
      }
    ]
  },
  "plan.rename": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Plan ID.",
        "minimum": 1
      },
      {
        "name": "newTitle",
        "type": "string",
        "required": true,
        "description": "Updated non-empty plan title."
      }
    ]
  },
  "plan.add_note": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Note heading."
      },
      {
        "name": "body",
        "type": "string",
        "required": true,
        "description": "Note content."
      }
    ]
  },
  "plan.add_checklist": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Checklist title."
      },
      {
        "name": "items",
        "type": "array",
        "required": true,
        "description": "List of checklist item strings.",
        "items": { "type": "string" }
      }
    ]
  },
  "plan.add_checklist_item": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "parentChecklistItemId",
        "type": "integer",
        "required": true,
        "description": "PlanItem ID of the parent CHECKLIST group.",
        "minimum": 1
      },
      {
        "name": "text",
        "type": "string",
        "required": true,
        "description": "Checklist sub-item text."
      }
    ]
  },
  "plan.toggle_checklist_item": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "checklistItemId",
        "type": "integer",
        "required": true,
        "description": "PlanChecklistItem ID.",
        "minimum": 1
      },
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Parent Plan ID.",
        "minimum": 1
      },
      {
        "name": "checked",
        "type": "boolean",
        "required": true,
        "description": "True to check, false to uncheck."
      }
    ]
  },
  "plan.add_task": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Task title."
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Task description."
      },
      {
        "name": "dueAtMillis",
        "type": "integer",
        "required": false,
        "description": "Optional due timestamp in epoch milliseconds."
      }
    ]
  },
  "plan.toggle_task": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "taskId",
        "type": "integer",
        "required": true,
        "description": "PlanItem ID of the TASK.",
        "minimum": 1
      },
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Parent Plan ID.",
        "minimum": 1
      },
      {
        "name": "completed",
        "type": "boolean",
        "required": true,
        "description": "True if completed, false otherwise."
      }
    ]
  },
  "plan.add_metric": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "label",
        "type": "string",
        "required": true,
        "description": "Metric label (e.g., Target Down Payment)."
      },
      {
        "name": "value",
        "type": "string",
        "required": true,
        "description": "Metric value (e.g., $60,000)."
      },
      {
        "name": "unit",
        "type": "string",
        "required": false,
        "description": "Optional metric unit or timeframe."
      }
    ]
  },
  "plan.archive": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Target Plan ID.",
        "minimum": 1
      },
      {
        "name": "archived",
        "type": "boolean",
        "required": true,
        "description": "True to archive, false to restore to ACTIVE."
      }
    ]
  },
  "plan.delete": {
    "riskClassification": "DESTRUCTIVE_OR_SENSITIVE",
    "parameters": [
      {
        "name": "planId",
        "type": "integer",
        "required": true,
        "description": "Plan ID to delete.",
        "minimum": 1
      }
    ]
  },
  "history.search": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "query",
        "type": "string",
        "required": false,
        "description": "Optional search text matching title, inputs, or result."
      },
      {
        "name": "calculatorId",
        "type": "string",
        "required": false,
        "description": "Optional calculator key filter.",
        "enum": {
          "dynamic": "availableCalculatorIds"
        }
      },
      {
        "name": "favoritesOnly",
        "type": "boolean",
        "required": false,
        "description": "If true, returns only favorited history entries."
      },
      {
        "name": "limit",
        "type": "integer",
        "required": false,
        "description": "Maximum records to return (default 20).",
        "minimum": 1,
        "maximum": 100
      }
    ]
  },
  "saved.search": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "query",
        "type": "string",
        "required": false,
        "description": "Optional search text matching title, calculatorTitle, inputsSummary, or resultSummary."
      },
      {
        "name": "calculatorId",
        "type": "string",
        "required": false,
        "description": "Optional calculator key filter.",
        "enum": {
          "dynamic": "availableCalculatorIds"
        }
      }
    ]
  },
  "saved.get_detail": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID.",
        "minimum": 1
      }
    ]
  },
  "saved.recalculate": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID.",
        "minimum": 1
      },
      {
        "name": "overrideInputs",
        "type": "object",
        "required": false,
        "description": "Optional map of input parameters to override.",
        "additionalProperties": true
      },
      {
        "name": "updateSavedRecord",
        "type": "boolean",
        "required": false,
        "description": "If true, updates the SavedCalculation record with the new result."
      }
    ]
  },
  "saved.rename": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID.",
        "minimum": 1
      },
      {
        "name": "newTitle",
        "type": "string",
        "required": true,
        "description": "New non-empty title."
      }
    ]
  },
  "saved.duplicate": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID to copy.",
        "minimum": 1
      }
    ]
  },
  "saved.format_share_text": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID.",
        "minimum": 1
      }
    ]
  },
  "saved.delete": {
    "riskClassification": "DESTRUCTIVE_OR_SENSITIVE",
    "parameters": [
      {
        "name": "savedCalculationId",
        "type": "integer",
        "required": true,
        "description": "SavedCalculation ID to delete.",
        "minimum": 1
      }
    ]
  },
  "history.delete": {
    "riskClassification": "DESTRUCTIVE_OR_SENSITIVE",
    "parameters": [
      {
        "name": "historyId",
        "type": "integer",
        "required": false,
        "description": "Specific CalculationHistory ID to delete.",
        "minimum": 1
      },
      {
        "name": "clearAll",
        "type": "boolean",
        "required": false,
        "description": "If true, clears all calculation history."
      }
    ]
  },
  "calendar.list_upcoming": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "daysAhead",
        "type": "integer",
        "required": false,
        "description": "Number of days ahead to inspect (1 to 365, default 30).",
        "minimum": 1,
        "maximum": 365
      },
      {
        "name": "typeFilter",
        "type": "string",
        "required": false,
        "description": "Optional ScheduleType filter.",
        "enum": {
          "dynamic": "supportedScheduleTypes"
        }
      }
    ]
  },
  "calendar.search": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "query",
        "type": "string",
        "required": true,
        "description": "Search query string."
      },
      {
        "name": "typeFilter",
        "type": "string",
        "required": false,
        "description": "Optional ScheduleType filter.",
        "enum": {
          "dynamic": "supportedScheduleTypes"
        }
      }
    ]
  },
  "calendar.get_detail": {
    "riskClassification": "READ_ONLY",
    "parameters": [
      {
        "name": "scheduleId",
        "type": "string",
        "required": true,
        "description": "Compound schedule ID (e.g., 'schedule_12' or '12')."
      }
    ]
  },
  "calendar.create_task": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Schedule entry title."
      },
      {
        "name": "startAtMillis",
        "type": "integer",
        "required": true,
        "description": "Start timestamp in epoch milliseconds.",
        "minimum": 1
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Optional notes or description."
      },
      {
        "name": "endAtMillis",
        "type": "integer",
        "required": false,
        "description": "Optional end timestamp in epoch milliseconds."
      },
      {
        "name": "allDay",
        "type": "boolean",
        "required": false,
        "description": "Whether the schedule is an all-day item."
      },
      {
        "name": "recurrence",
        "type": "string",
        "required": false,
        "description": "Recurrence rule (NONE, DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM:...)."
      },
      {
        "name": "reminderOffsetMinutes",
        "type": "integer",
        "required": false,
        "description": "Minutes before startAtMillis to trigger notification (e.g., 0, 5, 15, 30, 60, 1440).",
        "minimum": 0,
        "maximum": 10080
      },
      {
        "name": "linkedPlanId",
        "type": "integer",
        "required": false,
        "description": "Optional linked Plan ID.",
        "minimum": 1
      },
      {
        "name": "linkedSavedCalculationId",
        "type": "integer",
        "required": false,
        "description": "Optional linked SavedCalculation ID.",
        "minimum": 1
      },
      {
        "name": "amount",
        "type": "number",
        "required": false,
        "description": "Optional financial amount associated with this schedule.",
        "minimum": 0
      },
      {
        "name": "currencyCode",
        "type": "string",
        "required": false,
        "description": "Optional currency symbol or ISO code."
      },
      {
        "name": "category",
        "type": "string",
        "required": false,
        "description": "Optional financial category label."
      }
    ]
  },
  "calendar.create_reminder": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Schedule entry title."
      },
      {
        "name": "startAtMillis",
        "type": "integer",
        "required": true,
        "description": "Start timestamp in epoch milliseconds.",
        "minimum": 1
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Optional notes or description."
      },
      {
        "name": "endAtMillis",
        "type": "integer",
        "required": false,
        "description": "Optional end timestamp in epoch milliseconds."
      },
      {
        "name": "allDay",
        "type": "boolean",
        "required": false,
        "description": "Whether the schedule is an all-day item."
      },
      {
        "name": "recurrence",
        "type": "string",
        "required": false,
        "description": "Recurrence rule (NONE, DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM:...)."
      },
      {
        "name": "reminderOffsetMinutes",
        "type": "integer",
        "required": false,
        "description": "Minutes before startAtMillis to trigger notification (e.g., 0, 5, 15, 30, 60, 1440).",
        "minimum": 0,
        "maximum": 10080
      },
      {
        "name": "linkedPlanId",
        "type": "integer",
        "required": false,
        "description": "Optional linked Plan ID.",
        "minimum": 1
      },
      {
        "name": "linkedSavedCalculationId",
        "type": "integer",
        "required": false,
        "description": "Optional linked SavedCalculation ID.",
        "minimum": 1
      },
      {
        "name": "amount",
        "type": "number",
        "required": false,
        "description": "Optional financial amount associated with this schedule.",
        "minimum": 0
      },
      {
        "name": "currencyCode",
        "type": "string",
        "required": false,
        "description": "Optional currency symbol or ISO code."
      },
      {
        "name": "category",
        "type": "string",
        "required": false,
        "description": "Optional financial category label."
      }
    ]
  },
  "calendar.create_event": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Schedule entry title."
      },
      {
        "name": "startAtMillis",
        "type": "integer",
        "required": true,
        "description": "Start timestamp in epoch milliseconds.",
        "minimum": 1
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Optional notes or description."
      },
      {
        "name": "endAtMillis",
        "type": "integer",
        "required": false,
        "description": "Optional end timestamp in epoch milliseconds."
      },
      {
        "name": "allDay",
        "type": "boolean",
        "required": false,
        "description": "Whether the schedule is an all-day item."
      },
      {
        "name": "recurrence",
        "type": "string",
        "required": false,
        "description": "Recurrence rule (NONE, DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM:...)."
      },
      {
        "name": "reminderOffsetMinutes",
        "type": "integer",
        "required": false,
        "description": "Minutes before startAtMillis to trigger notification (e.g., 0, 5, 15, 30, 60, 1440).",
        "minimum": 0,
        "maximum": 10080
      },
      {
        "name": "linkedPlanId",
        "type": "integer",
        "required": false,
        "description": "Optional linked Plan ID.",
        "minimum": 1
      },
      {
        "name": "linkedSavedCalculationId",
        "type": "integer",
        "required": false,
        "description": "Optional linked SavedCalculation ID.",
        "minimum": 1
      },
      {
        "name": "amount",
        "type": "number",
        "required": false,
        "description": "Optional financial amount associated with this schedule.",
        "minimum": 0
      },
      {
        "name": "currencyCode",
        "type": "string",
        "required": false,
        "description": "Optional currency symbol or ISO code."
      },
      {
        "name": "category",
        "type": "string",
        "required": false,
        "description": "Optional financial category label."
      }
    ]
  },
  "calendar.create_financial_date": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "title",
        "type": "string",
        "required": true,
        "description": "Schedule entry title."
      },
      {
        "name": "startAtMillis",
        "type": "integer",
        "required": true,
        "description": "Start timestamp in epoch milliseconds.",
        "minimum": 1
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Optional notes or description."
      },
      {
        "name": "endAtMillis",
        "type": "integer",
        "required": false,
        "description": "Optional end timestamp in epoch milliseconds."
      },
      {
        "name": "allDay",
        "type": "boolean",
        "required": false,
        "description": "Whether the schedule is an all-day item."
      },
      {
        "name": "recurrence",
        "type": "string",
        "required": false,
        "description": "Recurrence rule (NONE, DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM:...)."
      },
      {
        "name": "reminderOffsetMinutes",
        "type": "integer",
        "required": false,
        "description": "Minutes before startAtMillis to trigger notification (e.g., 0, 5, 15, 30, 60, 1440).",
        "minimum": 0,
        "maximum": 10080
      },
      {
        "name": "linkedPlanId",
        "type": "integer",
        "required": false,
        "description": "Optional linked Plan ID.",
        "minimum": 1
      },
      {
        "name": "linkedSavedCalculationId",
        "type": "integer",
        "required": false,
        "description": "Optional linked SavedCalculation ID.",
        "minimum": 1
      },
      {
        "name": "amount",
        "type": "number",
        "required": false,
        "description": "Optional financial amount associated with this schedule.",
        "minimum": 0
      },
      {
        "name": "currencyCode",
        "type": "string",
        "required": false,
        "description": "Optional currency symbol or ISO code."
      },
      {
        "name": "category",
        "type": "string",
        "required": false,
        "description": "Optional financial category label."
      }
    ]
  },
  "calendar.update_schedule": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "scheduleId",
        "type": "integer",
        "required": true,
        "description": "Numeric ScheduleEntry ID.",
        "minimum": 1
      },
      {
        "name": "title",
        "type": "string",
        "required": false,
        "description": "Updated title."
      },
      {
        "name": "description",
        "type": "string",
        "required": false,
        "description": "Updated description."
      },
      {
        "name": "startAtMillis",
        "type": "integer",
        "required": false,
        "description": "Updated start timestamp in epoch milliseconds."
      },
      {
        "name": "reminderOffsetMinutes",
        "type": "integer",
        "required": false,
        "description": "Reminder offset in minutes before startAt (or -1 to disable reminder).",
        "minimum": -1,
        "maximum": 10080
      },
      {
        "name": "recurrence",
        "type": "string",
        "required": false,
        "description": "Recurrence rule (NONE, DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM:...)."
      },
      {
        "name": "amount",
        "type": "number",
        "required": false,
        "description": "Optional financial amount.",
        "minimum": 0
      }
    ]
  },
  "calendar.complete_item": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "scheduleId",
        "type": "string",
        "required": true,
        "description": "Schedule ID ('schedule_12', 'plan_task_5', or numeric ID)."
      },
      {
        "name": "completed",
        "type": "boolean",
        "required": true,
        "description": "True to mark completed, false to mark active."
      }
    ]
  },
  "calendar.snooze_reminder": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "scheduleId",
        "type": "integer",
        "required": true,
        "description": "Numeric ScheduleEntry ID.",
        "minimum": 1
      },
      {
        "name": "snoozeMinutes",
        "type": "integer",
        "required": false,
        "description": "Minutes to snooze (1 to 1440, default 15).",
        "minimum": 1,
        "maximum": 1440
      }
    ]
  },
  "calendar.delete_item": {
    "riskClassification": "DESTRUCTIVE_OR_SENSITIVE",
    "parameters": [
      {
        "name": "scheduleId",
        "type": "string",
        "required": true,
        "description": "Schedule ID ('schedule_12', 'plan_task_5', or numeric ID)."
      }
    ]
  },
  "settings.get": {
    "riskClassification": "READ_ONLY",
    "parameters": []
  },
  "settings.set_theme": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "themeMode",
        "type": "string",
        "required": true,
        "description": "Theme mode.",
        "enum": [
          "SYSTEM",
          "DARK",
          "LIGHT"
        ]
      }
    ]
  },
  "settings.set_currency": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "currencyCode",
        "type": "string",
        "required": true,
        "description": "Supported 3-letter ISO-4217 currency code (e.g. USD, EUR, GBP, NGN).",
        "enum": {
          "dynamic": "supportedCurrencyCodes"
        }
      }
    ]
  },
  "settings.set_tax_country": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": [
      {
        "name": "countryName",
        "type": "string",
        "required": true,
        "description": "Supported tax country preset name.",
        "enum": {
          "dynamic": "supportedTaxCountries"
        }
      }
    ]
  },
  "device.get_notification_status": {
    "riskClassification": "READ_ONLY",
    "parameters": []
  },
  "device.request_notification_permission": {
    "riskClassification": "REVERSIBLE_WRITE",
    "parameters": []
  },
  "device.refresh_widgets": {
    "riskClassification": "READ_ONLY",
    "parameters": []
  }
} as unknown as Record<AndroidToolId, ToolContract>;

export const ANDROID_TOOL_SCHEMA_DYNAMIC_ENUM_KEYS = [
  "availableCalculatorIds",
  "supportedRoutes",
  "supportedPlanTypes",
  "supportedScheduleTypes",
  "supportedCurrencyCodes",
  "supportedTaxCountries",
  "supportedTaxCountryCodes",
] as const;

export type AndroidToolDynamicContextKey = typeof ANDROID_TOOL_SCHEMA_DYNAMIC_ENUM_KEYS[number];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getDynamicValues(context: unknown, key: string): string[] | null {
  if (!isRecord(context)) return null;
  const raw = context[key];
  if (!Array.isArray(raw)) return null;
  const values = raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 100);
  return values.length ? [...new Set(values)] : null;
}

export function getAndroidToolArgumentSchemas(clientContext?: unknown): Record<string, JsonRecord> {
  const result: Record<string, JsonRecord> = {};
  for (const toolId of ANDROID_TOOL_IDS) {
    const contract = TOOL_CONTRACTS[toolId];
    const properties: JsonRecord = {};
    const required: string[] = [];
    for (const parameter of contract.parameters) {
      const dynamicKey = parameter.enum && !Array.isArray(parameter.enum)
        ? parameter.enum.dynamic : null;
      const dynamicValues = dynamicKey ? getDynamicValues(clientContext, dynamicKey) : null;
      const property: JsonRecord = {
        type: parameter.type,
        description: parameter.description,
        ...(parameter.minimum !== undefined ? { minimum: parameter.minimum } : {}),
        ...(parameter.maximum !== undefined ? { maximum: parameter.maximum } : {}),
        ...(Array.isArray(parameter.enum) ? { enum: [...parameter.enum] } : {}),
        ...(dynamicKey ? {
          "x-dexcalc-dynamic-enum-context": dynamicKey,
          ...(dynamicValues ? { enum: dynamicValues } : {}),
        } : {}),
        ...(parameter.additionalProperties !== undefined ? { additionalProperties: parameter.additionalProperties } : {}),
        ...(parameter.items ? { items: parameter.items } : {}),
      };
      properties[parameter.name] = property;
      if (parameter.required) required.push(parameter.name);
    }
    result[toolId] = {
      type: "object",
      properties,
      required,
      additionalProperties: false,
      riskClassification: contract.riskClassification,
      requiresApproval: contract.riskClassification === "DESTRUCTIVE_OR_SENSITIVE",
    };
  }
  return result;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function validateCalculatorInputs(calculatorId: string, inputs: JsonRecord, clientContext: unknown): string[] {
  const errors: string[] = [];
  const num = (key: string) => readNumber(inputs[key]);
  const id = calculatorId.trim().toUpperCase();
  switch (id) {
    case "CURRENCY": {
      const amount = num("amount");
      const from = String(inputs.fromCurrency ?? "").trim().toUpperCase();
      const to = String(inputs.toCurrency ?? "").trim().toUpperCase();
      if (amount === null || amount < 0) errors.push("CURRENCY amount must be >= 0");
      if (from.length !== 3) errors.push("CURRENCY fromCurrency must be a 3-letter ISO code");
      if (to.length !== 3) errors.push("CURRENCY toCurrency must be a 3-letter ISO code");
      break;
    }
    case "SALARY": {
      const gross = num("grossAmount");
      const tax = num("taxPercentage") ?? 0;
      const pension = num("pensionPercentage") ?? 0;
      if (gross === null || gross <= 0) errors.push("SALARY grossAmount must be > 0");
      if (tax < 0 || tax > 100) errors.push("SALARY taxPercentage must be between 0 and 100");
      if (pension < 0 || pension > 100) errors.push("SALARY pensionPercentage must be between 0 and 100");
      break;
    }
    case "TAX": {
      const gross = num("grossIncome");
      if (gross === null || gross <= 0) errors.push("TAX grossIncome must be > 0");
      const country = typeof inputs.country === "string" ? inputs.country.trim() : "";
      if (country) {
        const countries = getDynamicValues(clientContext, "supportedTaxCountries") ?? [];
        const countryCodes = getDynamicValues(clientContext, "supportedTaxCountryCodes") ?? [];
        const hasTaxPresetContext = countries.length > 0 || countryCodes.length > 0;
        if (!hasTaxPresetContext) {
          errors.push("Cannot validate TAX country because supportedTaxCountries or supportedTaxCountryCodes were not supplied by this device.");
        } else if (![...countries, ...countryCodes].some((item) => item.toLowerCase() === country.toLowerCase())) {
          errors.push("TAX country is not in the device's supported tax preset list.");
        }
      }
      break;
    }
    case "COMPOUND": {
      const principal = num("principal");
      const years = num("years");
      if (principal === null || principal < 0) errors.push("COMPOUND principal must be >= 0");
      if (years === null || years < 1 || years > 100) errors.push("COMPOUND years must be between 1 and 100");
      break;
    }
    case "MORTGAGE": {
      const homePrice = num("homePrice");
      const downPayment = num("downPayment") ?? 0;
      const termYears = num("loanTermYears") ?? 30;
      if (homePrice === null || homePrice <= 0) errors.push("MORTGAGE homePrice must be > 0");
      if (homePrice !== null && downPayment >= homePrice) errors.push("MORTGAGE downPayment must be less than homePrice");
      if (termYears <= 0 || termYears > 50) errors.push("MORTGAGE loanTermYears must be between 1 and 50");
      break;
    }
    case "LOAN": {
      const amount = num("loanAmount");
      const years = num("loanTermYears");
      if (amount === null || amount <= 0) errors.push("LOAN loanAmount must be > 0");
      if (years === null || years <= 0) errors.push("LOAN loanTermYears must be > 0");
      break;
    }
    case "MARGIN": {
      const revenue = num("revenue");
      const cost = num("cost");
      if (revenue === null || revenue <= 0) errors.push("MARGIN revenue must be > 0");
      if (cost === null || cost < 0) errors.push("MARGIN cost must be >= 0");
      break;
    }
    case "ROI": {
      const initial = num("initialInvestment");
      const finalReturn = num("finalReturn");
      if (initial === null || initial <= 0) errors.push("ROI initialInvestment must be > 0");
      if (finalReturn === null || finalReturn < 0) errors.push("ROI finalReturn must be >= 0");
      break;
    }
    case "BREAKEVEN": {
      const fixed = num("fixedCosts");
      const variable = num("variableCostPerUnit");
      const price = num("sellingPricePerUnit");
      if (fixed === null || fixed < 0) errors.push("BREAKEVEN fixedCosts must be >= 0");
      if (variable === null || variable < 0) errors.push("BREAKEVEN variableCostPerUnit must be >= 0");
      if (price === null || price <= 0) errors.push("BREAKEVEN sellingPricePerUnit must be > 0");
      if (variable !== null && price !== null && price <= variable) errors.push("BREAKEVEN sellingPricePerUnit must be greater than variableCostPerUnit");
      break;
    }
    case "DISCOUNT": {
      const price = num("originalPrice");
      const discount = num("discountPercent");
      if (price === null || price <= 0) errors.push("DISCOUNT originalPrice must be > 0");
      if (discount === null || discount < 0 || discount > 100) errors.push("DISCOUNT discountPercent must be between 0 and 100");
      break;
    }
    case "PERCENTAGE":
      if (num("valX") === null) errors.push("PERCENTAGE valX is required");
      if (num("valY") === null) errors.push("PERCENTAGE valY is required");
      break;
  }
  return errors;
}

/** Reject malformed or invented arguments before the local Android tool can see them. */
export function validateAndroidToolArguments(
  toolId: string,
  value: unknown,
  clientContext?: unknown,
): { valid: boolean; errors: string[] } {
  if (!(ANDROID_TOOL_IDS as readonly string[]).includes(toolId)) {
    return { valid: false, errors: ["Tool ID is not allowlisted by the DexCalc Android registry."] };
  }
  if (!isRecord(value)) return { valid: false, errors: ["Arguments must be a JSON object."] };
  const contract = TOOL_CONTRACTS[toolId as AndroidToolId];
  const allowed = new Set(contract.parameters.map((parameter) => parameter.name));
  const errors: string[] = [];

  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`Unexpected parameter '${key}'. This tool does not accept it.`);
  }

  for (const parameter of contract.parameters) {
    const raw = value[parameter.name];
    if (raw === undefined || raw === null) {
      if (parameter.required) errors.push(`Missing required parameter '${parameter.name}'.`);
      continue;
    }

    switch (parameter.type) {
      case "string": {
        if (typeof raw !== "string") {
          errors.push(`Parameter '${parameter.name}' must be a string.`);
          break;
        }
        const normalized = raw.trim();
        if (parameter.required && !normalized) errors.push(`Parameter '${parameter.name}' must not be blank.`);
        if (Array.isArray(parameter.enum) && !parameter.enum.includes(normalized)) {
          errors.push(`Parameter '${parameter.name}' must be one of: ${parameter.enum.join(", ")}.`);
        } else if (parameter.enum && !Array.isArray(parameter.enum)) {
          const dynamic = getDynamicValues(clientContext, parameter.enum.dynamic);
          if (!dynamic) {
            errors.push(`Cannot validate '${parameter.name}' because clientContext.${parameter.enum.dynamic} was not supplied by this device.`);
          } else if (!dynamic.includes(normalized)) {
            errors.push(`Parameter '${parameter.name}' is not in the device's supported ${parameter.enum.dynamic} list.`);
          }
        }
        break;
      }
      case "number":
      case "integer": {
        const number = readNumber(raw);
        if (number === null || (parameter.type === "integer" && !Number.isInteger(number))) {
          errors.push(`Parameter '${parameter.name}' must be a finite ${parameter.type}.`);
          break;
        }
        if (parameter.minimum !== undefined && number < parameter.minimum) errors.push(`Parameter '${parameter.name}' must be >= ${parameter.minimum}.`);
        if (parameter.maximum !== undefined && number > parameter.maximum) errors.push(`Parameter '${parameter.name}' must be <= ${parameter.maximum}.`);
        break;
      }
      case "boolean":
        if (typeof raw !== "boolean") errors.push(`Parameter '${parameter.name}' must be a boolean.`);
        break;
      case "array":
        if (!Array.isArray(raw)) errors.push(`Parameter '${parameter.name}' must be an array/list.`);
        break;
      case "object":
        if (!isRecord(raw)) errors.push(`Parameter '${parameter.name}' must be an object/map.`);
        break;
    }
  }

  if (errors.length === 0 && (toolId === "calc.run" || toolId === "calc.save")) {
    const calculatorId = String(value.calculatorId ?? "");
    const inputs = isRecord(value.inputs) ? value.inputs : {};
    errors.push(...validateCalculatorInputs(calculatorId, inputs, clientContext));
  }
  return { valid: errors.length === 0, errors };
}

export function getAndroidToolRiskClassification(toolId: AndroidToolId): ToolContract["riskClassification"] {
  return TOOL_CONTRACTS[toolId].riskClassification;
}

export const ANDROID_TOOL_ARGUMENT_SCHEMA_COUNT = Object.keys(TOOL_CONTRACTS).length;

/** Fail loudly in tests/startup if the Android registry and server contract ever drift. */
export function hasCompleteAndroidToolArgumentSchemas(): boolean {
  return ANDROID_TOOL_IDS.length === ANDROID_TOOL_ARGUMENT_SCHEMA_COUNT
    && ANDROID_TOOL_IDS.every((toolId) => TOOL_CONTRACTS[toolId] !== undefined
      && TOOL_CONTRACTS[toolId].riskClassification === getToolRiskClass(toolId));
}

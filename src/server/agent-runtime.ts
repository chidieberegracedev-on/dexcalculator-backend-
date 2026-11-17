import { randomUUID } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { serverConfig } from "./config.js";
import { createSupabaseAdminClient } from "./supabase-admin.js";
import {
  ANDROID_TOOL_IDS,
  createAndroidToolDeclaration,
  DESTRUCTIVE_TOOL_IDS,
  getToolRiskClass,
  TOOL_CALL_NAME,
  type AndroidToolId,
} from "./agent-tool-catalog.js";
import { verifyRequestUser, sendAuthError } from "./auth.js";

type JsonObject = Record<string, unknown>;
type RunStatus =
  | "queued"
  | "planning"
  | "running"
  | "awaiting_tool"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export interface PendingAndroidTool {
  toolCallId: string;
  toolId: AndroidToolId;
  arguments: JsonObject;
}

interface PendingApproval {
  approvalId: string;
  toolCall: PendingAndroidTool;
  summary: string;
}

interface OpenAIResponse {
  id?: string;
  status?: string;
  output?: Array<Record<string, unknown>>;
  output_text?: string;
  error?: unknown;
  usage?: Record<string, unknown>;
  model?: string;
  incomplete_details?: unknown;
  [key: string]: unknown;
}

export interface AgentRequestContext {
  user: User;
  db: ReturnType<typeof createSupabaseAdminClient>;
}

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeToolResultStatus(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.toLowerCase().replace(/^status_/, "");
}

function isSuccessfulToolResult(result: JsonObject): boolean {
  return result.ok === true
    || ["success", "completed", "deduplicated"].includes(normalizeToolResultStatus(result.status));
}

function getToolResultOutput(result: JsonObject, ok: boolean): unknown {
  return result.output ?? result.data ?? result.result ?? result.error
    ?? (ok ? {} : {
      status: normalizeToolResultStatus(result.status) || "failed",
      message: "The device tool did not complete successfully.",
    });
}

export function getBody(req: VercelRequest): JsonObject {
  if (isRecord(req.body)) return req.body;
  if (typeof req.body === "string") {
    try {
      const parsed: unknown = JSON.parse(req.body);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function sendError(
  res: VercelResponse,
  status: number,
  code: string,
  message: string,
): void {
  res.status(status).json({ ok: false, error: { code, message } });
}

export async function requireAgentContext(
  req: VercelRequest,
  res: VercelResponse,
): Promise<AgentRequestContext | null> {
  const auth = await verifyRequestUser(req);
  if (!auth.ok) {
    sendAuthError(res, auth);
    return null;
  }
  try {
    return { user: auth.user, db: createSupabaseAdminClient() };
  } catch {
    sendError(res, 503, "BACKEND_NOT_CONFIGURED", "The agent backend is not configured yet.");
    return null;
  }
}

export function requireOpenAIConfig(res: VercelResponse): boolean {
  if (!serverConfig.openaiApiKey) {
    sendError(res, 503, "AI_NOT_CONFIGURED", "The OpenAI API key is not configured yet.");
    return false;
  }
  return true;
}

function openAIHeaders(): Record<string, string> {
  const key = serverConfig.openaiApiKey;
  if (!key) throw new Error("OPENAI_API_KEY_MISSING");
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`,
  };
}

async function openAIRequest(path: string, init: RequestInit): Promise<OpenAIResponse> {
  const response = await fetch(`https://api.openai.com/v1/responses${path}`, {
    ...init,
    headers: { ...openAIHeaders(), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(25_000),
  });
  const raw = await response.text();
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    parsed = { raw: raw.slice(0, 1000) };
  }
  if (!response.ok) {
    const error = isRecord(parsed) && isRecord(parsed.error) ? parsed.error : {};
    const message = typeof error.message === "string"
      ? error.message
      : isRecord(parsed) && typeof parsed.message === "string" ? parsed.message : "OpenAI request failed.";
    throw new Error(`OPENAI_HTTP_${response.status}: ${message}`);
  }
  if (!isRecord(parsed)) throw new Error("OPENAI_INVALID_RESPONSE");
  return parsed as OpenAIResponse;
}

function normalizeClientContext(clientContext: unknown): JsonObject {
  const context = isRecord(clientContext) ? clientContext : {};
  const available = Array.isArray(context.availableToolIds)
    ? context.availableToolIds
        .filter((value): value is string => typeof value === "string")
        .filter((value) => (ANDROID_TOOL_IDS as readonly string[]).includes(value))
        .slice(0, ANDROID_TOOL_IDS.length)
    : [...ANDROID_TOOL_IDS];
  return {
    timezone: typeof context.timezone === "string" ? context.timezone.slice(0, 80)
      : typeof context.timezoneId === "string" ? context.timezoneId.slice(0, 80) : "Africa/Lagos",
    defaultCurrency: typeof context.defaultCurrency === "string"
      ? context.defaultCurrency.slice(0, 8)
      : typeof context.currency === "string" ? context.currency.slice(0, 8) : "NGN",
    selectedTaxCountry: typeof context.selectedTaxCountry === "string"
      ? context.selectedTaxCountry.slice(0, 60) : "Nigeria",
    currentRoute: typeof context.currentRoute === "string" ? context.currentRoute.slice(0, 120) : "unknown",
    locale: typeof context.locale === "string" ? context.locale.slice(0, 20) : "en",
    appVersion: typeof context.appVersion === "string" ? context.appVersion.slice(0, 40) : "unknown",
    availableToolIds: available,
  };
}

function getAvailableToolIds(clientContext: unknown): AndroidToolId[] {
  const context = normalizeClientContext(clientContext);
  return Array.isArray(context.availableToolIds)
    ? context.availableToolIds as AndroidToolId[]
    : [...ANDROID_TOOL_IDS];
}

function buildSystemInstruction(clientContext: unknown): string {
  const safeContext = normalizeClientContext(clientContext);
  return [
    "You are DexCalc Agent, the action-oriented assistant inside a financial calculator and planning app.",
    "You can inspect or change app data only by calling run_android_action with an exact tool ID from the supplied declaration.",
    "Never claim an action succeeded until Android returns a successful tool result.",
    "For calculations, always use calc.run and the existing calculator engine. Do not mentally estimate or invent calculated financial results.",
    "Do not invent IDs, plans, saved calculations, dates, app state, permissions or user data.",
    "When a required detail is missing, ask a concise clarification rather than guessing.",
    "The Android device validates exact parameters, permissions and destructive-action approvals. Never try to bypass those controls.",
    "Keep final answers concise and useful. Do not reveal internal reasoning or hidden chain of thought.",
    `For the final answer, return JSON matching AgentStructuredResponse: { "summaryText": string, "blocks": [{ "id": string, "type": "heading|text|list|table|metrics|chart|calculation_card|plan_preview|schedule_preview|checklist|copy_card|action_buttons|error", "title"?: string, "subtitle"?: string, "body"?: string, "items"?: string[], "ordered"?: boolean, "tableHeaders"?: string[], "tableRows"?: string[][], "metrics"?: [{"label": string, "value": string}], "chartPoints"?: [{"label": string, "value": number}], "copyText"?: string }], "continuationChips": [{"id": string, "label": string, "prompt": string}], "isPartial": false }. Every block must include id and type. Do not return HTML or executable content.`,
    `Device context (not a source of financial data): ${JSON.stringify(safeContext)}`,
    `Available Android tools for this run: ${getAvailableToolIds(safeContext).join(", ")}`,
  ].join("\n");
}

const AGENT_STRUCTURED_RESPONSE_SCHEMA = {
  "type": "object",
  "properties": {
    "summaryText": {
      "type": "string"
    },
    "blocks": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "type": {
            "type": "string",
            "enum": [
              "heading",
              "text",
              "list",
              "table",
              "metrics",
              "chart",
              "calculation_card",
              "plan_preview",
              "schedule_preview",
              "checklist",
              "copy_card",
              "action_buttons",
              "approval_card",
              "error"
            ]
          },
          "title": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "subtitle": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "body": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "items": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "ordered": {
            "type": "boolean"
          },
          "tableHeaders": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "tableRows": {
            "type": "array",
            "items": {
              "type": "array",
              "items": {
                "type": "string"
              }
            }
          },
          "metrics": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "label": {
                  "type": "string"
                },
                "value": {
                  "type": "string"
                },
                "delta": {
                  "anyOf": [
                    {
                      "type": "string"
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "isPositive": {
                  "anyOf": [
                    {
                      "type": "boolean"
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "required": [
                "label",
                "value",
                "delta",
                "isPositive"
              ],
              "additionalProperties": false
            }
          },
          "chartPoints": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "label": {
                  "type": "string"
                },
                "value": {
                  "type": "number"
                },
                "secondaryValue": {
                  "anyOf": [
                    {
                      "type": "number"
                    },
                    {
                      "type": "null"
                    }
                  ]
                }
              },
              "required": [
                "label",
                "value",
                "secondaryValue"
              ],
              "additionalProperties": false
            }
          },
          "calculationCard": {
            "anyOf": [
              {
                "type": "object",
                "properties": {
                  "calculatorId": {
                    "type": "string"
                  },
                  "calculatorTitle": {
                    "type": "string"
                  },
                  "primaryLabel": {
                    "type": "string"
                  },
                  "primaryResult": {
                    "type": "string"
                  },
                  "inputsSummary": {
                    "type": "string"
                  },
                  "savedCalculationId": {
                    "anyOf": [
                      {
                        "type": "integer"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "supportingMetrics": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": {
                          "type": "string"
                        },
                        "value": {
                          "type": "string"
                        },
                        "delta": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "isPositive": {
                          "anyOf": [
                            {
                              "type": "boolean"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        }
                      },
                      "required": [
                        "label",
                        "value",
                        "delta",
                        "isPositive"
                      ],
                      "additionalProperties": false
                    }
                  },
                  "breakdownRows": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": {
                          "type": "string"
                        },
                        "value": {
                          "type": "string"
                        },
                        "delta": {
                          "anyOf": [
                            {
                              "type": "string"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        },
                        "isPositive": {
                          "anyOf": [
                            {
                              "type": "boolean"
                            },
                            {
                              "type": "null"
                            }
                          ]
                        }
                      },
                      "required": [
                        "label",
                        "value",
                        "delta",
                        "isPositive"
                      ],
                      "additionalProperties": false
                    }
                  }
                },
                "required": [
                  "calculatorId",
                  "calculatorTitle",
                  "primaryLabel",
                  "primaryResult",
                  "inputsSummary",
                  "savedCalculationId",
                  "supportingMetrics",
                  "breakdownRows"
                ],
                "additionalProperties": false
              },
              {
                "type": "null"
              }
            ]
          },
          "planPreview": {
            "anyOf": [
              {
                "type": "object",
                "properties": {
                  "planId": {
                    "type": "integer"
                  },
                  "title": {
                    "type": "string"
                  },
                  "planType": {
                    "type": "string"
                  },
                  "completedCount": {
                    "type": "integer"
                  },
                  "totalCount": {
                    "type": "integer"
                  },
                  "progressPercent": {
                    "type": "integer"
                  },
                  "highlights": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    }
                  }
                },
                "required": [
                  "planId",
                  "title",
                  "planType",
                  "completedCount",
                  "totalCount",
                  "progressPercent",
                  "highlights"
                ],
                "additionalProperties": false
              },
              {
                "type": "null"
              }
            ]
          },
          "schedulePreview": {
            "anyOf": [
              {
                "type": "object",
                "properties": {
                  "scheduleId": {
                    "type": "string"
                  },
                  "title": {
                    "type": "string"
                  },
                  "scheduleType": {
                    "type": "string"
                  },
                  "startAtMillis": {
                    "type": "integer"
                  },
                  "formattedDateTime": {
                    "type": "string"
                  },
                  "recurrenceSummary": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "reminderOffsetMinutes": {
                    "anyOf": [
                      {
                        "type": "integer"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  },
                  "amountFormatted": {
                    "anyOf": [
                      {
                        "type": "string"
                      },
                      {
                        "type": "null"
                      }
                    ]
                  }
                },
                "required": [
                  "scheduleId",
                  "title",
                  "scheduleType",
                  "startAtMillis",
                  "formattedDateTime",
                  "recurrenceSummary",
                  "reminderOffsetMinutes",
                  "amountFormatted"
                ],
                "additionalProperties": false
              },
              {
                "type": "null"
              }
            ]
          },
          "checklistItems": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "integer"
                },
                "planId": {
                  "type": "integer"
                },
                "text": {
                  "type": "string"
                },
                "isChecked": {
                  "type": "boolean"
                }
              },
              "required": [
                "id",
                "planId",
                "text",
                "isChecked"
              ],
              "additionalProperties": false
            }
          },
          "copyText": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "actions": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "string"
                },
                "label": {
                  "type": "string"
                },
                "route": {
                  "anyOf": [
                    {
                      "type": "string"
                    },
                    {
                      "type": "null"
                    }
                  ]
                },
                "toolRequest": {
                  "type": "null"
                },
                "isPrimary": {
                  "type": "boolean"
                }
              },
              "required": [
                "id",
                "label",
                "route",
                "toolRequest",
                "isPrimary"
              ],
              "additionalProperties": false
            }
          },
          "approvalRequest": {
            "type": "null"
          },
          "errorCode": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "isRecoverable": {
            "type": "boolean"
          }
        },
        "required": [
          "id",
          "type",
          "title",
          "subtitle",
          "body",
          "items",
          "ordered",
          "tableHeaders",
          "tableRows",
          "metrics",
          "chartPoints",
          "calculationCard",
          "planPreview",
          "schedulePreview",
          "checklistItems",
          "copyText",
          "actions",
          "approvalRequest",
          "errorCode",
          "isRecoverable"
        ],
        "additionalProperties": false
      }
    },
    "continuationChips": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "label": {
            "type": "string"
          },
          "prompt": {
            "type": "string"
          }
        },
        "required": [
          "id",
          "label",
          "prompt"
        ],
        "additionalProperties": false
      }
    },
    "isPartial": {
      "type": "boolean"
    }
  },
  "required": [
    "summaryText",
    "blocks",
    "continuationChips",
    "isPartial"
  ],
  "additionalProperties": false
} as const;

export async function createOpenAIResponse(args: {
  message?: string;
  clientContext?: unknown;
  previousResponseId?: string;
  functionResults?: Array<Record<string, unknown>>;
}): Promise<OpenAIResponse> {
  const availableToolIds = getAvailableToolIds(args.clientContext);
  const body: JsonObject = {
    model: serverConfig.openaiModelId,
    instructions: buildSystemInstruction(args.clientContext),
    tools: availableToolIds.length > 0
      ? [createAndroidToolDeclaration(availableToolIds)]
      : undefined,
    tool_choice: "auto",
    parallel_tool_calls: true,
    reasoning: { effort: "low" },
    background: true,
    store: true,
    max_output_tokens: 4096,
    text: {
      format: {
        type: "json_schema",
        name: "dexcalc_agent_response",
        strict: true,
        schema: AGENT_STRUCTURED_RESPONSE_SCHEMA,
      },
      verbosity: "low",
    },
    input: args.functionResults ?? args.message ?? "",
  };
  if (args.previousResponseId) body.previous_response_id = args.previousResponseId;
  return openAIRequest("", { method: "POST", body: JSON.stringify(body) });
}

export async function getOpenAIResponse(id: string): Promise<OpenAIResponse> {
  return openAIRequest(`/${encodeURIComponent(id)}`, { method: "GET" });
}

export async function cancelOpenAIResponse(id: string): Promise<void> {
  await openAIRequest(`/${encodeURIComponent(id)}/cancel`, { method: "POST" });
}

function extractText(response: OpenAIResponse): string {
  if (typeof response.output_text === "string") return response.output_text.trim();
  const parts: string[] = [];
  for (const item of response.output ?? []) {
    if (item.type !== "message" || !Array.isArray(item.content)) continue;
    for (const block of item.content) {
      if (isRecord(block) && block.type === "output_text" && typeof block.text === "string") {
        parts.push(block.text);
      } else if (isRecord(block) && block.type === "refusal" && typeof block.refusal === "string") {
        parts.push(block.refusal);
      }
    }
  }
  return parts.join("\n").trim();
}

function parseToolCalls(
  response: OpenAIResponse,
  availableToolIds: readonly AndroidToolId[],
): PendingAndroidTool[] {
  const found: PendingAndroidTool[] = [];
  for (const item of response.output ?? []) {
    if (item.type !== "function_call" || item.name !== TOOL_CALL_NAME) continue;
    const callId = typeof item.call_id === "string" ? item.call_id : "";
    if (!callId) throw new Error("OPENAI_FUNCTION_CALL_ID_MISSING");
    let parsedArguments: unknown = item.arguments;
    if (typeof parsedArguments === "string") {
      try { parsedArguments = JSON.parse(parsedArguments); }
      catch { throw new Error("OPENAI_FUNCTION_ARGUMENTS_INVALID_JSON"); }
    }
    if (!isRecord(parsedArguments)) throw new Error("OPENAI_FUNCTION_ARGUMENTS_NOT_OBJECT");
    const toolId = typeof parsedArguments.tool_id === "string" ? parsedArguments.tool_id : "";
    const toolArguments = parsedArguments.arguments;
    if (!(availableToolIds as readonly string[]).includes(toolId)) {
      throw new Error("OPENAI_REQUESTED_UNAVAILABLE_ANDROID_TOOL");
    }
    if (!isRecord(toolArguments)) throw new Error("OPENAI_ANDROID_TOOL_ARGUMENTS_NOT_OBJECT");
    found.push({
      toolCallId: callId,
      toolId: toolId as AndroidToolId,
      arguments: toolArguments,
    });
  }
  return found;
}

function toToolRequest(call: PendingAndroidTool): JsonObject {
  return {
    toolCallId: call.toolCallId,
    requestId: call.toolCallId,
    name: call.toolId,
    toolId: call.toolId,
    arguments: call.arguments,
    idempotencyKey: call.toolCallId,
    requiresApproval: DESTRUCTIVE_TOOL_IDS.has(call.toolId),
    riskClass: getToolRiskClass(call.toolId),
    reason: DESTRUCTIVE_TOOL_IDS.has(call.toolId)
      ? "This operation permanently deletes local DexCalc data and requires your confirmation."
      : undefined,
  };
}

export function toAndroidRunStatus(status: string): string {
  switch (status) {
    case "awaiting_tool": return "awaiting_continuation";
    case "running": return "executing_local_tools";
    default: return status;
  }
}

function humanizeToolId(toolId: string): string {
  return toolId.split(".").pop()?.replace(/_/g, " ") ?? toolId;
}

export function toApprovalRequest(approval: JsonObject, runId: string): JsonObject {
  const toolId = typeof approval.name === "string" ? approval.name : "unknown";
  const requestId = typeof approval.toolCallId === "string" ? approval.toolCallId : randomUUID();
  const reason = typeof approval.summary === "string" ? approval.summary : "This action requires your approval.";
  return {
    approvalId: approval.approvalId,
    runId,
    toolRequest: {
      requestId,
      toolId,
      arguments: isRecord(approval.arguments) ? approval.arguments : {},
      idempotencyKey: requestId,
      requiresApproval: true,
      reason,
    },
    title: `Confirm ${humanizeToolId(toolId)}`,
    description: reason,
    impactSummary: "This operation permanently changes or deletes local DexCalc data. Review the details before proceeding.",
    riskClassification: "DESTRUCTIVE_OR_SENSITIVE",
    createdAt: Date.now(),
  };
}

function normalizeStructuredResponse(text: string): JsonObject {
  let parsed: unknown = null;
  if (text.trim().startsWith("{")) {
    try { parsed = JSON.parse(text); } catch { parsed = null; }
  }
  if (isRecord(parsed) && Array.isArray(parsed.blocks)) {
    const blocks = parsed.blocks.filter(isRecord).map((block) => ({
      ...block,
      id: typeof block.id === "string" ? block.id : randomUUID(),
      type: typeof block.type === "string"
        ? block.type
        : typeof block.kind === "string" ? (block.kind === "metric" ? "metrics" : block.kind) : "text",
      body: typeof block.body === "string" ? block.body
        : typeof block.text === "string" ? block.text : undefined,
    }));
    return {
      summaryText: typeof parsed.summaryText === "string" ? parsed.summaryText
        : typeof parsed.summary === "string" ? parsed.summary : "",
      blocks,
      continuationChips: Array.isArray(parsed.continuationChips) ? parsed.continuationChips : [],
      isPartial: parsed.isPartial === true,
    };
  }
  const plain = text.trim() || "Your request is complete.";
  return {
    summaryText: plain,
    blocks: [{ id: randomUUID(), type: "text", body: plain }],
    continuationChips: [],
    isPartial: false,
  };
}

async function insertEvent(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  userId: string,
  eventType: string,
  payload: JsonObject = {},
): Promise<void> {
  const { error } = await db.from("agent_run_events").insert({
    run_id: runId,
    user_id: userId,
    event_type: eventType,
    payload,
  });
  if (error) throw new Error(`AGENT_EVENT_WRITE_FAILED: ${error.message}`);
}

/** Return persisted timeline rows so Android can merge events deterministically by ID. */
export async function getRunEvents(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  userId: string,
): Promise<JsonObject[]> {
  const { data, error } = await db.from("agent_run_events")
    .select("id,event_type,payload,created_at")
    .eq("run_id", runId)
    .eq("user_id", userId)
    .order("id", { ascending: true })
    .limit(50);
  if (error) throw new Error(`AGENT_EVENT_READ_FAILED: ${error.message}`);
  return (data ?? []).map((row) => {
    const payload = isRecord(row.payload) ? row.payload : {};
    return {
      ...payload,
      id: String(row.id),
      runId,
      type: row.event_type,
      timestamp: Date.parse(String(row.created_at)) || Date.now(),
      title: typeof payload.title === "string" ? payload.title : undefined,
      message: typeof payload.message === "string" ? payload.message
        : typeof payload.label === "string" ? payload.label : undefined,
      toolId: typeof payload.toolId === "string" ? payload.toolId : undefined,
      toolRequestId: typeof payload.toolRequestId === "string" ? payload.toolRequestId
        : typeof payload.toolCallId === "string" ? payload.toolCallId : undefined,
      deltaText: typeof payload.deltaText === "string" ? payload.deltaText : undefined,
      errorCode: typeof payload.errorCode === "string" ? payload.errorCode : undefined,
      createdAt: row.created_at,
    };
  });
}

export async function getThreadMessages(
  db: ReturnType<typeof createSupabaseAdminClient>,
  threadId: string,
  userId: string,
): Promise<JsonObject[]> {
  const { data, error } = await db.from("agent_messages")
    .select("id,role,content,created_at")
    .eq("thread_id", threadId)
    .eq("user_id", userId)
    .order("id", { ascending: true })
    .limit(100);
  if (error) throw new Error(`AGENT_MESSAGE_READ_FAILED: ${error.message}`);
  return (data ?? []).map((row) => {
    const content = isRecord(row.content) ? row.content : {};
    const structured = row.role === "assistant" && Array.isArray(content.blocks) ? content : null;
    const messageText = typeof content.text === "string" ? content.text
      : typeof content.summaryText === "string" ? content.summaryText
      : typeof content.message === "string" ? content.message
      : row.role === "assistant" && Array.isArray(content.blocks)
        ? content.blocks.filter(isRecord).map((block) => typeof block.body === "string"
          ? block.body : typeof block.text === "string" ? block.text : "").filter(Boolean).join("\n")
        : JSON.stringify(row.content ?? {});
    return {
      id: String(row.id),
      role: row.role,
      content: messageText,
      createdAt: Date.parse(String(row.created_at)) || Date.now(),
      structuredResponse: structured,
    };
  });
}

async function updateRun(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  patch: JsonObject,
): Promise<void> {
  const { error } = await db.from("agent_runs").update({
    ...patch,
    updated_at: new Date().toISOString(),
  }).eq("id", runId);
  if (error) throw new Error(`AGENT_RUN_WRITE_FAILED: ${error.message}`);
}

async function saveAssistantMessage(
  db: ReturnType<typeof createSupabaseAdminClient>,
  threadId: string,
  userId: string,
  response: JsonObject,
): Promise<void> {
  const { error } = await db.from("agent_messages").insert({
    thread_id: threadId,
    user_id: userId,
    role: "assistant",
    content: response,
  });
  if (error) throw new Error(`AGENT_MESSAGE_WRITE_FAILED: ${error.message}`);
}

async function saveInteractionState(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  state: {
    interactionId?: string | null;
    pendingToolCalls?: PendingAndroidTool[];
    pendingApproval?: PendingApproval | null;
    providerState?: JsonObject;
  },
): Promise<void> {
  const { error } = await db.from("agent_run_state").upsert({
    run_id: runId,
    provider: "openai",
    provider_interaction_id: state.interactionId,
    pending_tool_calls: state.pendingToolCalls ?? [],
    pending_approval: state.pendingApproval ?? null,
    provider_state: state.providerState ?? {},
    updated_at: new Date().toISOString(),
  }, { onConflict: "run_id" });
  if (error) throw new Error(`AGENT_STATE_WRITE_FAILED: ${error.message}`);
}

export async function getInteractionState(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
): Promise<JsonObject | null> {
  const { data, error } = await db.from("agent_run_state")
    .select("*").eq("run_id", runId).maybeSingle();
  if (error) throw new Error(`AGENT_STATE_READ_FAILED: ${error.message}`);
  return isRecord(data) ? data : null;
}

export async function getLatestThreadInteraction(
  db: ReturnType<typeof createSupabaseAdminClient>,
  threadId: string,
  userId: string,
): Promise<string | null> {
  const { data: latestRun, error: runError } = await db.from("agent_runs")
    .select("id")
    .eq("thread_id", threadId)
    .eq("user_id", userId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (runError) throw new Error(`AGENT_THREAD_CONTEXT_READ_FAILED: ${runError.message}`);
  if (!latestRun) return null;

  const { data: state, error: stateError } = await db.from("agent_run_state")
    .select("provider_interaction_id")
    .eq("run_id", latestRun.id)
    .maybeSingle();
  if (stateError) throw new Error(`AGENT_THREAD_STATE_READ_FAILED: ${stateError.message}`);
  return typeof state?.provider_interaction_id === "string"
    ? state.provider_interaction_id
    : null;
}

export async function getOwnedRun(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  userId: string,
): Promise<JsonObject | null> {
  const { data, error } = await db.from("agent_runs")
    .select("id,thread_id,user_id,status,response,error,started_at,updated_at,completed_at")
    .eq("id", runId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`AGENT_RUN_READ_FAILED: ${error.message}`);
  return isRecord(data) ? data : null;
}

async function writeInteractionFailure(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  userId: string,
  error: unknown,
): Promise<void> {
  const message = error instanceof Error ? error.message : "Unknown agent failure";
  await updateRun(db, runId, {
    status: "failed",
    error: { code: "AGENT_EXECUTION_FAILED", message: message.slice(0, 300) },
    completed_at: new Date().toISOString(),
  });
  await insertEvent(db, runId, userId, "failed", { label: "The agent could not complete this request." });
}

export interface ProcessInteractionResult {
  status: RunStatus;
  toolRequests: JsonObject[];
  approval: JsonObject | null;
  assistant: JsonObject | null;
  events: Array<JsonObject>;
  interactionId: string | null;
}

export async function processInteraction(args: {
  db: ReturnType<typeof createSupabaseAdminClient>;
  interaction: OpenAIResponse;
  runId: string;
  threadId: string;
  userId: string;
  clientContext?: unknown;
  priorPendingCalls?: PendingAndroidTool[];
}): Promise<ProcessInteractionResult> {
  const interactionId = typeof args.interaction.id === "string" ? args.interaction.id : null;
  const safeClientContext = normalizeClientContext(args.clientContext);
  const calls = parseToolCalls(args.interaction, getAvailableToolIds(safeClientContext));
  const status = args.interaction.status ?? "in_progress";

  if (calls.length > 0) {
    const toolStartedEvents = calls.map((call) => ({
      type: "tool_started",
      toolCallId: call.toolCallId,
      toolId: call.toolId,
      label: `Working on ${call.toolId.replace(/[._]/g, " ")}`,
    }));
    for (const event of toolStartedEvents) {
      await insertEvent(args.db, args.runId, args.userId, "tool_started", {
        toolCallId: event.toolCallId,
        toolId: event.toolId,
        label: event.label,
      });
    }
    const firstDestructive = calls.find((call) => DESTRUCTIVE_TOOL_IDS.has(call.toolId));
    if (firstDestructive) {
      const approval: PendingApproval = {
        approvalId: randomUUID(),
        toolCall: firstDestructive,
        summary: `DexCalc needs your approval before ${firstDestructive.toolId} can run.`,
      };
      await saveInteractionState(args.db, args.runId, {
        interactionId,
        pendingToolCalls: calls,
        pendingApproval: approval,
        providerState: {
          status,
          model: args.interaction.model ?? serverConfig.openaiModelId,
          clientContext: safeClientContext,
        },
      });
      await updateRun(args.db, args.runId, { status: "awaiting_approval" });
      await insertEvent(args.db, args.runId, args.userId, "awaiting_approval", {
        label: "Waiting for your approval",
        toolId: firstDestructive.toolId,
      });
      return {
        status: "awaiting_approval",
        toolRequests: calls.map(toToolRequest),
        approval: {
          approvalId: approval.approvalId,
          toolCallId: firstDestructive.toolCallId,
          name: firstDestructive.toolId,
          arguments: firstDestructive.arguments,
          summary: approval.summary,
        },
        assistant: null,
        events: [
          ...toolStartedEvents,
          { type: "awaiting_approval", label: "Waiting for your approval" },
        ],
        interactionId,
      };
    }

    await saveInteractionState(args.db, args.runId, {
      interactionId,
      pendingToolCalls: calls,
      pendingApproval: null,
      providerState: {
          status,
          model: args.interaction.model ?? serverConfig.openaiModelId,
          clientContext: safeClientContext,
        },
    });
    await updateRun(args.db, args.runId, { status: "awaiting_tool" });
    return {
      status: "awaiting_tool",
      toolRequests: calls.map(toToolRequest),
      approval: null,
      assistant: null,
      events: toolStartedEvents,
      interactionId,
    };
  }

  if (status === "completed") {
    const text = extractText(args.interaction);
    const assistant = normalizeStructuredResponse(text);
    await saveInteractionState(args.db, args.runId, {
      interactionId,
      pendingToolCalls: [],
      pendingApproval: null,
      providerState: {
        status,
        usage: args.interaction.usage ?? {},
        clientContext: safeClientContext,
      },
    });
    await saveAssistantMessage(args.db, args.threadId, args.userId, assistant);
    await updateRun(args.db, args.runId, {
      status: "completed",
      response: assistant,
      error: null,
      completed_at: new Date().toISOString(),
    });
    await args.db.from("agent_threads").update({ updated_at: new Date().toISOString() }).eq("id", args.threadId);
    await insertEvent(args.db, args.runId, args.userId, "completed", { label: "Completed" });
    return {
      status: "completed",
      toolRequests: [],
      approval: null,
      assistant,
      events: [{ type: "completed", label: "Completed" }],
      interactionId,
    };
  }

  if (status === "failed" || status === "cancelled" || status === "incomplete") {
    const terminalStatus: RunStatus = status === "cancelled" ? "cancelled" : "failed";
    const message = status === "cancelled"
      ? "This run was cancelled."
      : "The OpenAI response could not be completed.";
    await updateRun(args.db, args.runId, {
      status: terminalStatus,
      error: { code: `OPENAI_${status.toUpperCase()}`, message },
      completed_at: new Date().toISOString(),
    });
    await insertEvent(args.db, args.runId, args.userId, terminalStatus, { label: message });
    return {
      status: terminalStatus,
      toolRequests: [],
      approval: null,
      assistant: null,
      events: [{ type: terminalStatus, label: message }],
      interactionId,
    };
  }

  await saveInteractionState(args.db, args.runId, {
    interactionId,
    pendingToolCalls: [],
    pendingApproval: null,
    providerState: {
          status,
          model: args.interaction.model ?? serverConfig.openaiModelId,
          clientContext: safeClientContext,
        },
  });
  await updateRun(args.db, args.runId, { status: "running" });
  return {
    status: "running",
    toolRequests: [],
    approval: null,
    assistant: null,
    events: [],
    interactionId,
  };
}

export async function submitToolResults(args: {
  db: ReturnType<typeof createSupabaseAdminClient>;
  run: JsonObject;
  userId: string;
  runId: string;
  toolResults: Array<JsonObject>;
  interactionId?: string;
  approvalId?: string;
  clientContext?: unknown;
}): Promise<ProcessInteractionResult> {
  const state = await getInteractionState(args.db, args.runId);
  if (!state || typeof state.provider_interaction_id !== "string") {
    throw new Error("AGENT_INTERACTION_NOT_FOUND");
  }
  if (args.interactionId && args.interactionId !== state.provider_interaction_id) {
    throw new Error("TOOL_RESULT_INTERACTION_MISMATCH");
  }
  const storedContext = isRecord(state.provider_state) ? state.provider_state.clientContext : undefined;
  const effectiveClientContext = args.clientContext ?? storedContext;
  const pending = Array.isArray(state.pending_tool_calls)
    ? state.pending_tool_calls.filter(isRecord) as unknown as PendingAndroidTool[]
    : [];
  const resultSteps: Array<JsonObject> = [];
  const seen = new Set<string>();

  for (const result of args.toolResults) {
    const callId = typeof result.toolCallId === "string"
      ? result.toolCallId
      : typeof result.requestId === "string" ? result.requestId : "";
    const pendingCall = pending.find((call) => call.toolCallId === callId);
    if (!pendingCall || seen.has(callId)) throw new Error("TOOL_RESULT_NOT_MATCHED_TO_PENDING_CALL");
    const reportedToolId = result.name ?? result.toolId;
    if (reportedToolId !== pendingCall.toolId) throw new Error("TOOL_RESULT_NAME_MISMATCH");
    const pendingApproval = isRecord(state.pending_approval) ? state.pending_approval : null;
    if (pendingApproval && isRecord(pendingApproval.toolCall)
      && pendingApproval.toolCall.toolCallId === callId
      && pendingApproval.approvalId !== args.approvalId) {
      throw new Error("TOOL_RESULT_REQUIRES_APPROVAL");
    }
    const ok = isSuccessfulToolResult(result);
    const output = getToolResultOutput(result, ok);
    resultSteps.push({
      type: "function_call_output",
      call_id: callId,
      output: JSON.stringify({ tool_id: pendingCall.toolId, ok, output }),
    });
    seen.add(callId);

    await args.db.from("agent_messages").insert({
      thread_id: args.run.thread_id,
      user_id: args.userId,
      role: "tool",
      content: { toolCallId: callId, toolId: pendingCall.toolId, ok, output },
    });
    await insertEvent(args.db, args.runId, args.userId, "tool_completed", {
      toolCallId: callId,
      toolId: pendingCall.toolId,
      ok,
    });
  }

  const remaining = pending.filter((call) => !seen.has(call.toolCallId));
  if (remaining.length > 0) {
    const nextDestructive = remaining.find((call) => DESTRUCTIVE_TOOL_IDS.has(call.toolId));
    if (nextDestructive) {
      const approval: PendingApproval = {
        approvalId: randomUUID(),
        toolCall: nextDestructive,
        summary: `DexCalc needs your approval before ${nextDestructive.toolId} can run.`,
      };
      await saveInteractionState(args.db, args.runId, {
        interactionId: state.provider_interaction_id,
        pendingToolCalls: remaining,
        pendingApproval: approval,
        providerState: isRecord(state.provider_state) ? state.provider_state : {},
      });
      await updateRun(args.db, args.runId, { status: "awaiting_approval" });
      await insertEvent(args.db, args.runId, args.userId, "awaiting_approval", {
        label: "Waiting for your approval",
        toolId: nextDestructive.toolId,
      });
      return {
        status: "awaiting_approval",
        toolRequests: [],
        approval: {
          approvalId: approval.approvalId,
          toolCallId: nextDestructive.toolCallId,
          name: nextDestructive.toolId,
          arguments: nextDestructive.arguments,
          summary: approval.summary,
        },
        assistant: null,
        events: [
          ...resultSteps.map((step) => ({
            type: "tool_completed",
            toolCallId: step.call_id,
          })),
          { type: "awaiting_approval", label: "Waiting for your approval" },
        ],
        interactionId: state.provider_interaction_id,
      };
    }

    await saveInteractionState(args.db, args.runId, {
      interactionId: state.provider_interaction_id,
      pendingToolCalls: remaining,
      pendingApproval: null,
      providerState: isRecord(state.provider_state) ? state.provider_state : {},
    });
    await updateRun(args.db, args.runId, { status: "awaiting_tool" });
    return {
      status: "awaiting_tool",
      toolRequests: remaining.map(toToolRequest),
      approval: null,
      assistant: null,
      events: resultSteps.map((step) => ({
        type: "tool_completed",
        toolCallId: step.call_id,
      })),
      interactionId: state.provider_interaction_id,
    };
  }

  if (resultSteps.length === 0) throw new Error("NO_TOOL_RESULTS_RECEIVED");
  await updateRun(args.db, args.runId, { status: "running" });
  const interaction = await createOpenAIResponse({
    previousResponseId: state.provider_interaction_id,
    functionResults: resultSteps,
    clientContext: effectiveClientContext,
  });
  return processInteraction({
    db: args.db,
    interaction,
    runId: args.runId,
    threadId: String(args.run.thread_id),
    userId: args.userId,
    clientContext: effectiveClientContext,
  });
}

export async function submitApproval(args: {
  db: ReturnType<typeof createSupabaseAdminClient>;
  run: JsonObject;
  userId: string;
  runId: string;
  approvalId: string;
  approved: boolean;
  toolResult?: unknown;
  userNote?: string;
  clientContext?: unknown;
}): Promise<ProcessInteractionResult> {
  const state = await getInteractionState(args.db, args.runId);
  if (!state || !isRecord(state.pending_approval)) throw new Error("NO_PENDING_APPROVAL");
  const pendingApproval = state.pending_approval as unknown as PendingApproval;
  if (pendingApproval.approvalId !== args.approvalId) throw new Error("APPROVAL_ID_MISMATCH");
  const allPending = Array.isArray(state.pending_tool_calls)
    ? state.pending_tool_calls.filter(isRecord) as unknown as PendingAndroidTool[]
    : [];

  if (args.approved) {
    const call = allPending.find((item) => item.toolCallId === pendingApproval.toolCall.toolCallId);
    if (!call) throw new Error("APPROVED_TOOL_CALL_NOT_FOUND");

    // Support Android coordinator revisions that return the approved local tool
    // result in AgentApproveRequest. Older clients may approve first and execute
    // the returned pending request in a subsequent /continue round.
    if (isRecord(args.toolResult)) {
      const suppliedCallId = args.toolResult.toolCallId ?? args.toolResult.requestId;
      const suppliedName = args.toolResult.name ?? args.toolResult.toolId;
      if (suppliedCallId !== undefined && suppliedCallId !== call.toolCallId) {
        throw new Error("APPROVAL_TOOL_RESULT_ID_MISMATCH");
      }
      if (suppliedName !== undefined && suppliedName !== call.toolId) {
        throw new Error("APPROVAL_TOOL_RESULT_NAME_MISMATCH");
      }
      const ok = isSuccessfulToolResult(args.toolResult);
      const output = args.toolResult.output ?? args.toolResult.data ?? args.toolResult.result
        ?? args.toolResult.error ?? (ok ? {} : (args.userNote || "The approved device action did not complete."));
      return submitToolResults({
        db: args.db,
        run: args.run,
        runId: args.runId,
        userId: args.userId,
        interactionId: String(state.provider_interaction_id),
        approvalId: args.approvalId,
        toolResults: [{ toolCallId: call.toolCallId, name: call.toolId, ok, output }],
        clientContext: args.clientContext ?? (isRecord(state.provider_state) ? state.provider_state.clientContext : undefined),
      });
    }

    await saveInteractionState(args.db, args.runId, {
      interactionId: typeof state.provider_interaction_id === "string" ? state.provider_interaction_id : null,
      pendingToolCalls: allPending,
      pendingApproval: null,
      providerState: { ...(isRecord(state.provider_state) ? state.provider_state : {}), approvedAt: new Date().toISOString() },
    });
    await updateRun(args.db, args.runId, { status: "awaiting_tool" });
    return {
      status: "awaiting_tool",
      toolRequests: [toToolRequest(call)],
      approval: null,
      assistant: null,
      events: [],
      interactionId: typeof state.provider_interaction_id === "string" ? state.provider_interaction_id : null,
    };
  }

  const resultSteps = allPending.map((call) => ({
    type: "function_call_output",
    call_id: call.toolCallId,
    output: JSON.stringify({
      tool_id: call.toolId,
      ok: false,
      output: call.toolCallId === pendingApproval.toolCall.toolCallId
        ? (args.userNote?.slice(0, 500) || "The user declined this action.")
        : "This parallel action was not executed because another action was declined.",
    }),
  }));
  await saveInteractionState(args.db, args.runId, {
    interactionId: typeof state.provider_interaction_id === "string" ? state.provider_interaction_id : null,
    pendingToolCalls: [],
    pendingApproval: null,
    providerState: { ...(isRecord(state.provider_state) ? state.provider_state : {}), approvalDeclinedAt: new Date().toISOString() },
  });
  const interaction = await createOpenAIResponse({
    previousResponseId: String(state.provider_interaction_id),
    functionResults: resultSteps,
    clientContext: args.clientContext ?? (isRecord(state.provider_state) ? state.provider_state.clientContext : undefined),
  });
  return processInteraction({
    db: args.db,
    interaction,
    runId: args.runId,
    threadId: String(args.run.thread_id),
    userId: args.userId,
    clientContext: args.clientContext ?? (isRecord(state.provider_state) ? state.provider_state.clientContext : undefined),
  });
}

export async function handleAgentAuth(
  req: VercelRequest,
  res: VercelResponse,
): Promise<AgentRequestContext | null> {
  return requireAgentContext(req, res);
}

export async function ensureThread(
  db: SupabaseClient,
  userId: string,
  threadId: unknown,
  firstMessage: string,
): Promise<{ id: string } | null> {
  if (typeof threadId === "string" && threadId.length > 0) {
    const { data, error } = await db.from("agent_threads").select("id")
      .eq("id", threadId).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(`THREAD_READ_FAILED: ${error.message}`);
    return data ? { id: String(data.id) } : null;
  }
  const title = firstMessage.replace(/\s+/g, " ").slice(0, 72) || "New conversation";
  const { data, error } = await db.from("agent_threads").insert({
    user_id: userId,
    title,
  }).select("id").single();
  if (error || !data) throw new Error(`THREAD_CREATE_FAILED: ${error?.message ?? "No thread returned"}`);
  return { id: String(data.id) };
}

export async function beginRun(args: {
  db: ReturnType<typeof createSupabaseAdminClient>;
  userId: string;
  threadId: string;
  message: string;
}): Promise<string> {
  const { data, error } = await args.db.from("agent_runs").insert({
    thread_id: args.threadId,
    user_id: args.userId,
    status: "planning",
  }).select("id").single();
  if (error || !data) throw new Error(`AGENT_RUN_CREATE_FAILED: ${error?.message ?? "No run returned"}`);
  const runId = String(data.id);
  const { error: stateError } = await args.db.from("agent_run_state").insert({
    run_id: runId,
    provider: "openai",
    pending_tool_calls: [],
  });
  if (stateError) throw new Error(`AGENT_STATE_CREATE_FAILED: ${stateError.message}`);
  const { error: messageError } = await args.db.from("agent_messages").insert({
    thread_id: args.threadId,
    user_id: args.userId,
    role: "user",
    content: { text: args.message },
  });
  if (messageError) throw new Error(`AGENT_USER_MESSAGE_WRITE_FAILED: ${messageError.message}`);
  await insertEvent(args.db, runId, args.userId, "planning", { label: "Planning your request" });
  return runId;
}

export function successEnvelope(
  threadId: string,
  runId: string,
  result: ProcessInteractionResult,
): JsonObject {
  const pendingApprovals = result.approval ? [toApprovalRequest(result.approval, runId)] : [];
  return {
    ok: true,
    threadId,
    conversationId: threadId,
    runId,
    interactionId: result.interactionId,
    status: toAndroidRunStatus(result.status),
    activeSkills: [],
    events: result.events,
    pendingToolRequests: result.toolRequests,
    pendingApprovals,
    messages: [],
    structuredResponse: result.assistant,
    errorCode: null,
    errorMessage: null,
    updatedAt: Date.now(),
    // Legacy aliases retained additively during Android DTO migration.
    assistant: result.assistant,
    toolRequests: result.toolRequests,
    approval: result.approval,
  };
}

export async function failRunSafely(
  db: ReturnType<typeof createSupabaseAdminClient>,
  runId: string,
  userId: string,
  error: unknown,
): Promise<void> {
  try {
    await writeInteractionFailure(db, runId, userId, error);
  } catch {
    // Preserve the original failure; callers still return a safe request error.
  }
}

export function validUuid(value: unknown): value is string {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export const knownToolIds = ANDROID_TOOL_IDS;

export const updateAgentRun = updateRun;
export const insertAgentRunEvent = insertEvent;

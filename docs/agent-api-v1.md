# DexCalc Agent API — v1 contract

This is the integration contract between the Android app and the Vercel backend. Keep it additive and versioned. Do not change response shapes without updating Android DTOs and this document together.

## Base URL and authentication

- Base URL comes from Android build configuration, e.g. `DEXCALC_API_BASE_URL`.
- All agent endpoints require `Authorization: Bearer <Supabase user access token>`.
- The Supabase publishable key is an app identifier, not user authentication.
- The backend verifies the token with Supabase Auth on every request.
- Never send OpenAI API keys or Supabase server secret keys from Android.

## Common conventions

- JSON request/response bodies, UTF-8.
- UUID strings for thread, run and approval IDs.
- UTC ISO-8601 timestamps.
- Errors:
  ```json
  {
    "ok": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "A short user-safe explanation",
      "requestId": "..."
    }
  }
  ```
- A successful action returns actual persisted state or actual tool execution requests. Never return a fabricated success.

## GET /api/health

No user token required. Returns service readiness with Android DTO fields `status`, `region`, `version` and millisecond epoch `timestamp`. Must not reveal secrets or secret values.

## GET /api/v1/agent/skills

Returns the app-owned skill catalog available to the current user.

Response:
```json
{
  "ok": true,
  "skills": [
    {
      "id": "financial-planning",
      "name": "Financial Planning",
      "description": "Help organize a financial goal into an actionable plan.",
      "version": "1.0.0"
    }
  ]
}
```

Skill metadata is descriptive. Skill content never grants permissions or executes scripts.

## POST /api/v1/agent/start

Starts a user turn.

Request:
```json
{
  "conversationId": null,
  "prompt": "Create a plan to save 500000 naira in six months",
  "clientContext": {
    "timezone": "Africa/Lagos",
    "currency": "NGN",
    "locale": "en-NG",
    "appVersion": "1.0.0",
    "defaultCurrency": "NGN",
    "selectedTaxCountry": "Nigeria",
    "currentRoute": "home",
    "availableToolIds": ["app.navigate", "calc.run", "plan.create"]
  },
  "deviceCapabilities": [
    "calc.run",
    "plan.list",
    "plan.create",
    "calendar.list_upcoming",
    "calendar.create_task"
  ]
}
```

Response (illustrative):
```json
{
  "ok": true,
  "threadId": "uuid",
  "conversationId": "uuid",
  "runId": "uuid",
  "interactionId": "openai-response-id",
  "status": "awaiting_tool",
  "events": [
    {
      "type": "planning",
      "label": "Preparing your savings plan"
    }
  ],
  "assistant": null,
  "toolRequests": [
    {
      "toolCallId": "call-id",
      "name": "plan.create",
      "arguments": {
        "title": "Save ₦500,000 in six months"
      }
    }
  ],
  "approval": null
}
```

The backend returns both `toolRequests` and the Android DTO alias `pendingToolRequests`. Each request includes `toolCallId` and `requestId` aliases plus the registry risk class. Android must still validate every requested tool name and argument against its local allowlist before execution. Unsupported tools must be rejected safely.
- Destructive tool results are rejected by `/continue` until the matching approval ID is supplied through the approval flow.

## POST /api/v1/agent/continue

Returns one or more Android-local tool results to the model and continues the same run.

The Android DTO permits a nullable `interactionId`; when supplied, the backend verifies it matches the pending interaction. A non-empty `toolResults` array is required to continue.

Request:
```json
{
  "runId": "uuid",
  "interactionId": "openai-response-id",
  "toolResults": [
    {
      "toolCallId": "call-id",
      "name": "plan.create",
      "ok": true,
      "output": {
        "planId": "local-room-id",
        "title": "Save ₦500,000 in six months"
      }
    }
  ]
}
```

Response uses Android's `AgentRun` DTO fields: `runId`, `status`, `interactionId`, `events`, `pendingToolRequests`, `pendingApprovals`, `messages`, and `structuredResponse`. Legacy aliases remain additive during migration.

Do not mark a tool as completed until Android reports the real result.

## POST /api/v1/agent/approve

Confirms or rejects an operation that the backend has explicitly marked as requiring approval.

Request:
```json
{
  "runId": "uuid",
  "approvalId": "uuid",
  "approved": true,
  "toolResult": null,
  "userNote": null
}
```

Response returns the updated run envelope. Destructive operations must never proceed without an explicit approval result.

## POST /api/v1/agent/cancel

Request:
```json
{
  "runId": "uuid"
}
```

Cancels a run when possible and persists the terminal status. A cancelled run must not continue issuing new Android tool requests.

## GET /api/v1/agent/status?runId=<uuid>

Returns persisted run status, recent events, any pending local tool request or approval, the OpenAI Responses API response ID (`interactionId`) needed for continuation, and the final response when complete. Responses include `threadId` and the Android DTO alias `conversationId`. Android can use this endpoint after process recreation or network reconnection.

## Structured assistant response

The final assistant payload uses typed blocks rather than model-authored HTML or executable code. Initial supported block kinds:

- `text`, `heading`, `list`, `table`
- `metric`, `chart`
- `calculation_card`, `plan_preview`, `schedule_preview`, `checklist`
- `copy_card`, `source_card`, `action_buttons`, `continuation_chips`
- `approval_card`, `error`

All action buttons must reference Android-owned allowlisted action IDs. Never accept arbitrary Android intents, SQL, shell commands, JavaScript, or executable HTML from the model.

## Device-local vs server-side responsibilities

Android executes:
- Room reads/writes for plans, checklists, calculations, history, saved calculations, calendar entries and reminders.
- Existing calculator engines.
- Navigation, settings/theme changes and UI-only actions.
- AlarmManager, notification permission/channel, widget and other Android OS interactions.
- Any action that needs the live device or its permissions.

Vercel executes:
- JWT verification and request authorization.
- OpenAI API calls and interaction continuation.
- Agent run orchestration, usage controls and server-side skill retrieval.
- Cloud thread/run/message/event persistence.
- Input validation, policy enforcement and audit metadata.

Supabase stores agent cloud infrastructure only in v1. Do not migrate the app's complete financial Room database to Postgres.

## Status and event names

Use only actual persisted or received events:
`planning`, `skill_loaded`, `tool_started`, `tool_completed`, `awaiting_approval`, `assistant_delta`, `completed`, `failed`, `cancelled`.

Never expose internal model reasoning. Display only concise action labels and observable tool progress.

# DexCalc Agent Response Blocks — Android Renderer Contract v1.0

**Status:** Canonical backend/frontend contract  
**Schema version:** `1.0`  
**Backend owner:** DexCalc Vercel backend  
**Android consumer:** DexCalc AI Agent renderer

This document defines the exact JSON that the Vercel backend returns for assistant content and the native Android components that must render it. The Android renderer must not infer component types from prose, parse HTML, or rely on undocumented fields.

## 1. Response envelope

Every completed assistant response uses this envelope:

```json
{
  "schemaVersion": "1.0",
  "summaryText": "Your savings projection is ready.",
  "blocks": [],
  "continuationSuggestions": [],
  "isPartial": false,
  "partialReason": null
}
```

| Field | Type | Rule |
|---|---|---|
| `schemaVersion` | string | Currently always `1.0` |
| `summaryText` | string | Plain-text fallback/accessibility summary. **Do not render it as a second visible answer when blocks are present.** |
| `blocks` | array | Ordered native render blocks. Render in array order. |
| `continuationSuggestions` | array | Suggested next prompts, rendered as chips/actions after the answer. |
| `isPartial` | boolean | True when the response is explicitly incomplete. |
| `partialReason` | string or null | Explains why the answer is partial. |

### Duplicate-rendering rule — mandatory

A response can arrive in more than one API field for backward compatibility (for example, `assistant`, `structuredResponse`, and the latest assistant message inside `messages`). Android must select **one authoritative representation** for a given assistant message:

1. Prefer the structured response attached to that message.
2. If the current run's `structuredResponse` is returned separately, use it only when the same assistant message is not already present in the message list.
3. Treat `summaryText` as fallback/accessibility text, not an additional visible paragraph when `blocks` is non-empty.
4. Merge messages by stable message ID. Never deduplicate different messages solely because their text is identical.

The backend's `messages[].structuredResponse` is authoritative for a persisted structured assistant message. The legacy `messages[].content` string is a fallback only when `structuredResponse` is null.

## 2. Common rendering rules

- Every block has a stable `id` and a `type`.
- Render blocks sequentially; do not reorder them by component type.
- Unknown block types must be skipped safely, while preserving the rest of the answer.
- Missing or malformed optional display data must degrade gracefully.
- Do not execute HTML, JavaScript, arbitrary URLs, arbitrary routes, or model-supplied Android tool calls from a response block.
- Actions use the finite `kind` enum documented below. Android maps each kind to an existing, explicitly allowed app action.
- Monetary values are supplied as formatted strings. Do not reformat or recalculate them in the renderer.
- Use DexCalc's existing Inter typography and light/dark semantic colour tokens. The JSON controls content, not theme colours.
- A preview must represent an object that Android has actually persisted or retrieved. Do not treat model-generated values as proof that a plan, schedule, calculation or checklist was saved.

## 3. Shared action object

Components that expose actions use this structure:

```json
{
  "id": "open-plan-1",
  "label": "Open plan",
  "kind": "open_plan",
  "targetId": "plan-uuid",
  "prompt": null,
  "isPrimary": true
}
```

Allowed `kind` values:

- `open_plan`
- `open_schedule`
- `open_calculator`
- `open_saved_calculation`
- `copy_text`
- `continue_prompt`

`targetId` and `prompt` are nullable. Do not allow arbitrary route strings or arbitrary tool IDs in response actions. Destructive actions and writes must go through the existing Android tool/approval protocol, not through a decorative response button.

## 4. Component types and exact JSON shapes

### 4.1 Heading

Use for section titles and hierarchy. `level` is the string `"1"`, `"2"`, or `"3"`.

```json
{
  "id": "heading-overview",
  "type": "heading",
  "text": "Your savings projection",
  "level": "1"
}
```

Android component: `AgentHeadingBlock`.

### 4.2 Paragraph

Use for normal assistant prose. Do not put every paragraph in a card.

```json
{
  "id": "paragraph-intro",
  "type": "paragraph",
  "text": "Based on your monthly contribution and the annual rate, here is the estimated growth over time.",
  "tone": "normal"
}
```

Allowed tone values: `normal`, `muted`, `positive`, `warning`, `critical`.

Android component: `AgentParagraphBlock`.

### 4.3 Ordered and unordered lists

```json
{
  "id": "list-next-steps",
  "type": "list",
  "title": "What happens next",
  "ordered": true,
  "items": [
    {"id": "step-1", "text": "Set your monthly contribution.", "detail": null},
    {"id": "step-2", "text": "Review the target date.", "detail": "You can change it at any time."}
  ]
}
```

Set `ordered` to false for bullets and true for numbered steps.

Android component: `AgentListBlock`.

### 4.4 Table

```json
{
  "id": "table-projection",
  "type": "table",
  "title": "Year-by-year projection",
  "headers": ["Year", "Contributions", "Estimated balance"],
  "rows": [
    ["1", "$3,600", "$3,750"],
    ["2", "$7,200", "$7,820"],
    ["3", "$10,800", "$12,190"]
  ],
  "caption": "Illustrative values returned by the calculation workflow."
}
```

Every row must have the same number of cells as `headers`. Monetary values remain strings.

Android component: `AgentTableBlock`.

### 4.5 Metrics

```json
{
  "id": "metrics-summary",
  "type": "metrics",
  "title": "Key figures",
  "metrics": [
    {
      "id": "target",
      "label": "Target balance",
      "value": "$25,000",
      "unit": null,
      "comparison": null,
      "trend": "unknown",
      "description": "Your selected savings target."
    },
    {
      "id": "monthly",
      "label": "Monthly contribution",
      "value": "$300",
      "unit": "per month",
      "comparison": null,
      "trend": "flat",
      "description": null
    }
  ]
}
```

Metric `trend` values: `up`, `down`, `flat`, `unknown`.

Android component: `AgentMetricsBlock`.

### 4.6 Chart

```json
{
  "id": "chart-growth",
  "type": "chart",
  "title": "Projected growth",
  "description": "Estimated balance over the selected period.",
  "chart": {
    "chartType": "line",
    "xAxisLabel": "Year",
    "yAxisLabel": "Balance",
    "valuePrefix": "$",
    "valueSuffix": null,
    "legendVisible": false,
    "series": [
      {
        "id": "balance",
        "label": "Estimated balance",
        "points": [
          {"label": "Year 1", "value": "3750"},
          {"label": "Year 2", "value": "7820"},
          {"label": "Year 3", "value": "12190"}
        ]
      }
    ]
  }
}
```

Allowed chart types: `line`, `bar`, `area`, `donut`. Series values are numeric JSON values. The model must not invent chart points; they must be derived from the relevant calculation or source data.

Android component: `AgentChartBlock`.

### 4.7 Calculation card

```json
{
  "id": "calculation-compound",
  "type": "calculation_card",
  "title": "Compound interest calculation",
  "calculation": {
    "calculatorId": "COMPOUND",
    "calculatorTitle": "Compound Interest",
    "primaryLabel": "Estimated future balance",
    "primaryValue": "$59,365.38",
    "currencyCode": "USD",
    "inputsSummary": "$1,000 initial deposit · 10 years · 8.5% annual rate",
    "savedCalculationId": null,
    "supportingMetrics": [
      {
        "id": "interest",
        "label": "Interest earned",
        "value": "$22,365.38",
        "unit": null,
        "comparison": null,
        "trend": "up",
        "description": null
      }
    ],
    "breakdown": [
      {"label": "Initial deposit", "value": "$1,000.00"},
      {"label": "Total contributions", "value": "$37,000.00"}
    ]
  },
  "actions": [
    {
      "id": "open-calculator",
      "label": "Open calculator",
      "kind": "open_calculator",
      "targetId": "COMPOUND",
      "prompt": null,
      "isPrimary": true
    }
  ]
}
```

Only display a saved calculation action/ID if Android confirms that the calculation was saved. Never treat the AI's proposed number as an authoritative calculator result.

Android component: `AgentCalculationCard`.

### 4.8 Plan preview

```json
{
  "id": "plan-preview-samsung",
  "type": "plan_preview",
  "title": "Your new savings plan",
  "plan": {
    "planId": "plan-uuid",
    "title": "Samsung Galaxy savings",
    "planType": "SAVINGS_PLAN",
    "description": "Save towards your new phone.",
    "targetAmountFormatted": "₦1,200,000",
    "deadlineFormatted": "30 June 2027",
    "progressPercent": 0,
    "completedCount": 0,
    "totalCount": 3,
    "status": "active",
    "highlights": ["Set a monthly savings target", "Review progress each month"]
  },
  "actions": [
    {
      "id": "open-plan",
      "label": "Open plan",
      "kind": "open_plan",
      "targetId": "plan-uuid",
      "prompt": null,
      "isPrimary": true
    }
  ]
}
```

A plan preview is only valid after Android returns a successful persisted plan result and real plan ID. Do not fabricate IDs, progress, checklist counts or persistence confirmations.

Android component: `AgentPlanPreviewCard`.

### 4.9 Schedule preview

```json
{
  "id": "schedule-preview-meeting",
  "type": "schedule_preview",
  "title": "Meeting reminder created",
  "schedule": {
    "scheduleId": "schedule-uuid",
    "title": "Coffee with my brand",
    "scheduleType": "reminder",
    "formattedDateTime": "18 November 2026, 11:50 AM",
    "timezone": "Africa/Lagos",
    "allDay": false,
    "recurrenceSummary": null,
    "reminderOffsetMinutes": 0,
    "amountFormatted": null,
    "category": "Meeting",
    "status": "scheduled"
  },
  "actions": [
    {
      "id": "open-schedule",
      "label": "View schedule",
      "kind": "open_schedule",
      "targetId": "schedule-uuid",
      "prompt": null,
      "isPrimary": true
    }
  ]
}
```

Allowed schedule types: `task`, `reminder`, `event`, `financial_date`. Allowed status values: `scheduled`, `completed`, `cancelled`.

A successful preview requires Android to confirm both Room persistence and the requested alarm/notification scheduling outcome. If alarm scheduling fails, show a partial-result or error component, not a successful reminder card.

Android component: `AgentSchedulePreviewCard`.

### 4.10 Interactive checklist

```json
{
  "id": "checklist-savings",
  "type": "checklist",
  "title": "Savings milestones",
  "checklist": {
    "checklistId": "checklist-uuid",
    "planId": "plan-uuid",
    "title": "Samsung Galaxy savings",
    "completedCount": 1,
    "totalCount": 3,
    "items": [
      {"id": "item-1", "text": "Choose a target amount", "detail": null, "checked": true, "canToggle": true},
      {"id": "item-2", "text": "Set monthly contributions", "detail": null, "checked": false, "canToggle": true},
      {"id": "item-3", "text": "Review the savings target", "detail": "Review at the end of each month.", "checked": false, "canToggle": true}
    ]
  }
}
```

Checklist toggles must call the existing allowlisted Android action and update from the actual tool result. The renderer must not locally mark an item complete before persistence succeeds.

Android component: `AgentChecklistBlock`.

### 4.11 Approval card — trusted run envelope, not model block JSON

Approval is deliberately **not** a model-generated block type. The backend creates this card from validated run state and returns it in the top-level `pendingApprovals` array beside `status: "awaiting_approval"`.

Example run envelope fragment:

```json
{
  "status": "awaiting_approval",
  "pendingApprovals": [
    {
      "approvalId": "approval-uuid",
      "runId": "run-uuid",
      "toolRequest": {
        "requestId": "call-uuid",
        "toolId": "plan.delete",
        "arguments": {"planId": "42"},
        "idempotencyKey": "call-uuid",
        "requiresApproval": true,
        "reason": "This operation permanently deletes a financial plan."
      },
      "title": "Confirm delete plan",
      "description": "This will permanently remove the selected plan.",
      "impactSummary": "The plan and its tasks will be deleted. Saved calculations remain intact.",
      "riskClassification": "DESTRUCTIVE_OR_SENSITIVE",
      "createdAt": 1795000000000
    }
  ]
}
```

Render each validated `pendingApprovals[]` entry using Android's `AgentApprovalCard`. Approve/decline must call the existing `/approve` endpoint using the real `runId` and `approvalId`. Never generate an approval ID from model content, and never allow a response block or ordinary action button to bypass the approval gate.

### 4.12 Document summary

```json
{
  "id": "document-summary-invoice",
  "type": "document_summary",
  "title": "Invoice overview",
  "document": {
    "fileName": "vendor-invoice.pdf",
    "mimeType": "application/pdf",
    "pageCount": 2,
    "summary": "The invoice requests payment for the listed services.",
    "keyFigures": [
      {
        "id": "invoice-total",
        "label": "Total due",
        "value": "₦245,000",
        "unit": null,
        "comparison": null,
        "trend": "unknown",
        "description": null
      }
    ],
    "dates": [
      {"label": "Due date", "date": "2026-12-01"}
    ],
    "warnings": [],
    "sourceReferences": [
      {"label": "Invoice total", "page": 2}
    ]
  }
}
```

Only present extracted values supported by the actual uploaded document. Include uncertainty or unreadable sections in `warnings`. Page references are one-based.

Android component: `AgentDocumentSummaryCard`.

### 4.13 Copy card

```json
{
  "id": "copy-payment-reference",
  "type": "copy_card",
  "title": "Payment details",
  "copy": {
    "label": "Payment reference",
    "text": "DEXCALC-2026-001",
    "contentType": "plain_text",
    "message": "Tap to copy this reference."
  }
}
```

Allowed content types: `plain_text`, `markdown`, `csv`.

Android component: `AgentCopyCard`.

### 4.14 Partial-result warning

```json
{
  "id": "partial-invoice",
  "type": "partial_result",
  "title": "Some invoice details need confirmation",
  "partial": {
    "message": "The total and supplier are readable, but the due date is unclear.",
    "reason": "unreadable_attachment",
    "missingInformation": ["Due date"],
    "canRetry": true,
    "retryLabel": "Upload a clearer copy",
    "relatedOperationId": "attachment-uuid"
  }
}
```

Allowed reasons: `missing_information`, `unreadable_attachment`, `incomplete_data`, `tool_failed`, `permission_required`, `partial_processing`.

Android component: `AgentPartialResultCard`.

### 4.15 Error card

```json
{
  "id": "error-reminder",
  "type": "error_card",
  "title": "Reminder not scheduled",
  "error": {
    "code": "ALARM_SCHEDULING_FAILED",
    "message": "DexCalc saved the event, but Android could not register its reminder alarm. Check notification and alarm permissions.",
    "recoverable": true,
    "retryLabel": "Retry reminder setup",
    "relatedOperationId": "schedule-uuid"
  }
}
```

An error card must represent a real failed operation or unavailable capability. Never fabricate success after an error.

Android component: `AgentErrorCard`.

## 5. Continuation suggestions

Suggestions are returned at the response root, not as a prose block:

```json
{
  "continuationSuggestions": [
    {"id": "add-reminder", "label": "Add a reminder", "prompt": "Remind me to review this plan next month."},
    {"id": "show-breakdown", "label": "Show the breakdown", "prompt": "Show me how this target was calculated."}
  ]
}
```

Tapping a suggestion should populate the composer. It must not auto-submit. This mirrors DexCalc's existing preset-prompt behaviour.

Android component: `AgentContinuationSuggestions`.

## 6. Streaming and partial responses

When backend streaming is available, text deltas and activity events are transport events, not completed render blocks. Android must not attempt to parse incomplete JSON as a finished component.

Only render structured blocks after:
- the final response JSON has completed,
- the backend has validated the response against schema version 1.0,
- and any Android tool operations represented by a preview have returned their actual results.

A partial response may set `isPartial: true` and `partialReason`; it must not claim that incomplete actions succeeded.

## 7. OpenAI strict-schema constraints

The backend uses OpenAI Structured Outputs with `strict: true`. Therefore:
- Every object has `additionalProperties: false`.
- Every declared property is required.
- Nullable values are represented explicitly with a null union.
- Block types use an `anyOf` containing one strict object schema per component type.
- No arbitrary HTML, script, CSS, route, tool-call or executable payload is permitted.

This contract follows the supported Structured Outputs JSON Schema subset. Backend validation remains mandatory for business rules not expressible in the schema.

## 8. Android implementation acceptance criteria

1. Create one native renderer per component type above.
2. Map each `type` to exactly one renderer.
3. Preserve block order.
4. Ignore unknown component types safely.
5. Never display `summaryText` again when structured blocks are already rendered.
6. Never render both legacy `assistant` and `structuredResponse` aliases for the same message.
7. Deduplicate messages by stable message ID, not text.
8. Render continuation suggestions as editable composer presets, not auto-submitting buttons.
9. Route card actions only through the finite action-kind mapping.
10. Use existing DexCalc tokens for light and dark themes.
11. Add one fixture JSON file per component and screenshot/unit tests for every renderer.
12. Test a complete answer containing multiple mixed block types in a single message.

## 9. Source of truth

- Backend schema: `src/server/agent-response-contract.ts`
- JSON Schema export: `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json`
- Renderer contract and examples: this document
- Android implementation: native Compose renderers consuming schema version `1.0`

Any contract change must update all three artifacts together and increment `schemaVersion` for breaking changes.

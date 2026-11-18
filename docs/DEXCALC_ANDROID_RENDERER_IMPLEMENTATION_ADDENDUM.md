# AI Studio Addendum — DexCalc Agent JSON Renderer v1.0

**This addendum is for the Android builder only.** It defines what the backend sends and what Jetpack Compose must render. Do not create or modify Vercel, OpenAI, Supabase, database migrations or server prompts from this assignment.

## Source of truth — read these three files first

1. `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md` — field-by-field examples for every renderer.
2. `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json` — exact strict JSON Schema used by OpenAI Structured Outputs.
3. `docs/DEXCALC_ANDROID_BACKEND_CONTRACT_V1.md` — request, upload, response envelope, tool lifecycle and approval rules.

Do not invent field names or accept a different schema because it is easier to render.

## 1. Response envelope

The backend returns an agent run envelope. The final assistant payload is inside `structuredResponse` (with `assistant` retained as a legacy alias):

```json
{
  "ok": true,
  "threadId": "thread-uuid",
  "conversationId": "thread-uuid",
  "runId": "run-uuid",
  "interactionId": "response-id",
  "status": "completed",
  "events": [],
  "pendingToolRequests": [],
  "pendingApprovals": [],
  "messages": [],
  "structuredResponse": {
    "schemaVersion": "1.0",
    "summaryText": "Your savings projection is ready.",
    "blocks": [
      {"id":"h1","type":"heading","text":"Your savings projection","level":"1"},
      {"id":"p1","type":"paragraph","text":"Here is the estimated growth based on your inputs.","tone":"normal"},
      {"id":"m1","type":"metrics","title":"Key figures","metrics":[
        {"id":"target","label":"Target balance","value":"₦1,200,000","unit":null,"comparison":null,"trend":"unknown","description":null}
      ]}
    ],
    "continuationSuggestions": [
      {"id":"s1","label":"Make this a goal","prompt":"Turn this projection into a savings plan."}
    ],
    "isPartial": false,
    "partialReason": null
  }
}
```

**Exactly-once rendering rule:**
- Prefer `structuredResponse`; use `assistant` only as a fallback.
- Never render both aliases.
- Never render `summaryText` as an extra paragraph when `blocks` contains content.
- The current run's assistant DB row is excluded from `messages` when that response is returned in the envelope.
- Reconcile optimistic messages using `clientMessageId` and stable server message IDs. Never deduplicate by message text.

## 2. Required native renderer map

Create or update one native Compose renderer for each backend block `type`. Preserve the `blocks[]` order.

| JSON `type` | Native renderer | Required fields |
|---|---|---|
| `heading` | `AgentHeadingBlock` | `id, text, level` |
| `paragraph` | `AgentParagraphBlock` | `id, text, tone` |
| `list` | `AgentListBlock` | `id, title, ordered, items[{id,text,detail}]` |
| `table` | `AgentTableBlock` | `id, title, headers[], rows[][], caption` |
| `metrics` | `AgentMetricsBlock` | `id, title, metrics[{id,label,value,unit,comparison,trend,description}]` |
| `chart` | `AgentChartBlock` | `id, title, description, chart{chartType,xAxisLabel,yAxisLabel,valuePrefix,valueSuffix,legendVisible,series[]}` |
| `calculation_card` | `AgentCalculationCard` | `id, title, calculation{calculatorId,calculatorTitle,primaryLabel,primaryValue,currencyCode,inputsSummary,savedCalculationId,supportingMetrics[],breakdown[]}, actions[]` |
| `plan_preview` | `AgentPlanPreviewCard` | `id, title, plan{planId,title,planType,description,targetAmountFormatted,deadlineFormatted,progressPercent,completedCount,totalCount,status,highlights[]}, actions[]` |
| `schedule_preview` | `AgentSchedulePreviewCard` | `id, title, schedule{scheduleId,title,scheduleType,formattedDateTime,timezone,allDay,recurrenceSummary,reminderOffsetMinutes,amountFormatted,category,status}, actions[]` |
| `checklist` | `AgentChecklistBlock` | `id, title, checklist{checklistId,planId,title,completedCount,totalCount,items[{id,text,detail,checked,canToggle}]}` |
| `document_summary` | `AgentDocumentSummaryCard` | `id, title, document{fileName,mimeType,pageCount,summary,keyFigures[],dates[],warnings[],sourceReferences[]}` |
| `copy_card` | `AgentCopyCard` | `id, title, copy{label,text,contentType,message}` |
| `partial_result` | `AgentPartialResultCard` | `id, title, partial{message,reason,missingInformation[],canRetry,retryLabel,relatedOperationId}` |
| `error_card` | `AgentErrorCard` | `id, title, error{code,message,recoverable,retryLabel,relatedOperationId}` |

Do not create a fake `approval_card` response-block type. Approval cards come from `pendingApprovals[]` in the trusted run envelope.

## 3. Important component details

### Headings and paragraphs
- `heading.level` is string `"1"`, `"2"` or `"3"`.
- `paragraph.tone` is `normal | muted | positive | warning | critical`.
- Keep prose readable; do not put every paragraph in a card.

### Lists and tables
- `list.ordered` controls numbered versus unordered layout.
- Every table row must have exactly the same cell count as `headers`.
- Table cells are strings, including formatted financial amounts.

### Metrics and charts
- Metric values are already formatted strings. Do not recalculate them.
- Metric trend is `up | down | flat | unknown`.
- Chart types are `line | bar | area | donut`.
- Chart point `value` is numeric, not a formatted currency string.

### Calculation, plan and schedule previews
- Use existing DexCalc visual language, Inter typography and semantic theme tokens.
- A preview is not proof of success. Only render a persisted plan/schedule/calculation after Android's local tool result confirms it.
- Use the supplied ID as the target for the approved native open action.
- Action `kind` values are only `open_plan | open_schedule | open_calculator | open_saved_calculation | copy_text | continue_prompt`.
- Never execute an arbitrary route or model-provided tool ID from an action.

### Interactive checklists
- Display the real `checked` state.
- Toggling an item must invoke the existing allowlisted Android plan/checklist operation.
- Update the visible checked state only after the real tool/database result succeeds.

### Approval cards — top-level run state

When `status` is `awaiting_approval`, render every item from `pendingApprovals[]` using `AgentApprovalCard`. The item includes `approvalId`, `runId`, `toolRequest`, `title`, `description`, `impactSummary`, `riskClassification` and `createdAt`.

Approve/decline calls the existing `/api/v1/agent/approve` endpoint with the exact run and approval IDs. Do not synthesize those IDs from a response block.

### Document summaries
- Page references are one-based.
- Do not invent extracted figures or due dates.
- Render uncertainty and unreadable areas from `warnings[]`.

### Partial results and errors
- `partial.reason` is one of `missing_information | unreadable_attachment | incomplete_data | tool_failed | permission_required | partial_processing`.
- Show retry only when `canRetry` is true.
- Error cards represent an actual backend/tool failure. Do not show a generic error when the action succeeded.

## 4. Continuation suggestions

Render `continuationSuggestions[]` after the answer as compact suggestion chips. Tapping a suggestion must populate the composer; it must not send automatically.

## 5. Unknown fields and unknown block types

- Ignore unknown block types safely and continue rendering subsequent blocks.
- Treat missing or malformed optional display data as a graceful fallback, not a crash.
- Never execute HTML, JavaScript, arbitrary URLs, raw tool names or arbitrary navigation destinations.
- JSON controls content only. Existing DexCalc theme tokens control all colours and typography.

## 6. Tests required before marking renderer complete

1. Fixture for every renderer type.
2. Mixed response with at least heading + paragraph + table + metrics + chart + calculation card + plan preview + schedule preview + checklist + document summary + copy card + partial result + error card.
3. `summaryText` does not duplicate blocks.
4. `assistant` alias does not duplicate `structuredResponse`.
5. Approval is rendered only from top-level `pendingApprovals[]`.
6. Unknown type is safely skipped.
7. Light and dark themes both render correctly.
8. A saved plan/schedule/calculation card opens the real local record.
9. Checklist toggles update only after confirmed Android execution.
10. Continuation chips populate the composer without auto-submitting.

**Do not modify backend files or Supabase.** The backend response schema and API contract are owned separately. Report any missing field or contract mismatch rather than inventing a new payload shape.

# AI Studio Addendum — DexCalc Agent Renderer Contract v1.0

**Audience:** Google AI Studio Android builder  
**Scope:** Android response models and Jetpack Compose renderers only  
**Backend implementation:** See the backend-owned contract files in this repository.

## Source of truth

1. `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md` — exact Android response fields and renderer examples.
2. `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json` — strict machine-readable schema used by OpenAI Structured Outputs.
3. `docs/DEXCALC_ANDROID_BACKEND_CONTRACT_V1.md` — HTTP envelope, attachment upload, tool lifecycle and approvals.

Do not invent field names. Canonical field names in those files take priority over older implementation notes.

## 1. Response envelope

The backend returns the final assistant payload under root `structuredResponse` and retains root `assistant` as a legacy alias. The structured response is:

```json
{
  "version": "1.0",
  "schemaVersion": "1.0",
  "mode": "answer",
  "title": null,
  "summaryText": "A plain-text fallback for notifications and empty-block responses.",
  "blocks": [
    {"id":"h1","type":"heading","title":null,"fallbackText":null,"text":"Your savings projection","level":"1"}
  ],
  "continuationSuggestions": [],
  "continuationChips": [],
  "isPartial": false,
  "partialReason": null
}
```

The root run envelope also contains `pendingApprovals[]`, `pendingToolRequests[]`, `events[]`, `messages[]`, `status`, `runId`, and thread identifiers.

### Exactly-once display rules

- Select one authoritative assistant response. Prefer `structuredResponse`; use `assistant` only as a fallback.
- Never display both aliases for one assistant turn.
- Do not render `summaryText` as an additional visible paragraph when `blocks[]` is non-empty.
- Merge conversation messages by stable message ID / `clientMessageId`, never by identical message text.
- Preserve block array order.
- A missing optional field must not crash the renderer. Use `fallbackText` for a known fallback; skip unknown blocks safely when no fallback exists.

## 2. Canonical Stage 1 and Stage 2 native block types

Implement one Compose renderer for every type below. These are the supported canonical types in the strict schema:

| Type | Native component | Main data |
|---|---|---|
| `heading` | `AgentHeadingBlock` | `text`, `level` |
| `paragraph` | `AgentParagraphBlock` | `text`, `tone` |
| `list` | `AgentListBlock` | `ordered`, `items[{id,text,detail}]` |
| `table` | `AgentTableBlock` | `headers`, `rows`, `caption` |
| `code` | `AgentCodeBlock` | `codeBlock{label,language,fileName,content}` |
| `citation` | `AgentCitationBlock` | `citation{text,sources[]}` |
| `metrics` | `AgentMetricsBlock` | `metrics[]` |
| `chart` | `AgentChartBlock` | `chart{chartType,series[]}` |
| `interactive_calculator` | `AgentInteractiveCalculatorBlock` | `calculator{calculatorId,inputs[],result}` |
| `diagram` | `AgentDiagramBlock` | `diagram{nodes,edges,highlight}` |
| `options` | `AgentOptionsCard` | `options{question,select,choices,submitLabel}` |
| `draft` | `AgentDraftCard` | `draft{kind,recipient,variants[]}` |
| `checklist` | `AgentChecklistBlock` | `checklist{checklistId,planId,items[]}` |
| `recipe` | `AgentRecipeCard` | `recipe{baseServings,ingredients[],steps[]}` |
| `map` | `AgentMapCard` | `map{mode,locations[],days[]}` |
| `images` | `AgentImageGalleryCard` | `imageGallery{query,images[]}` |
| `sports` | `AgentSportsCard` | `sports{league,games[],standings[]}` |
| `election` | `AgentElectionCard` | `election{race,rows[]}` |
| `connector` | `AgentConnectorCard` | `connector{options[]}` |
| `calculation_card` | `AgentCalculationCard` | `calculation`, `actions[]` |
| `plan_preview` | `AgentPlanPreviewCard` | `plan`, `actions[]` |
| `schedule_preview` | `AgentSchedulePreviewCard` | `schedule`, `actions[]` |
| `document_summary` | `AgentDocumentSummaryCard` | `document` |
| `copy_card` | `AgentCopyCard` | `copy` |
| `partial_result` | `AgentPartialResultCard` | `partial` |
| `error_card` | `AgentErrorCard` | `error` |

Each block has a stable `id`, a canonical `type`, nullable `title`, and nullable `fallbackText`. The exact nested property requirements, enums and examples are in the schema and renderer contract.

Older aliases such as `h`, `text`, `markdown`, `cite`, `flow`, `opts`, `check`, `imgs`, `score`, `elect`, `conn`, `plan`, `schedule`, `sched`, `partial`, `warning`, and `error` are normalized by the backend.

## 3. Approval security

Approval cards do **not** come from model-generated `blocks[]`. Render only trusted items in root `pendingApprovals[]` when the run status is `awaiting_approval`. Approve/decline must use the actual `runId` and `approvalId` through the existing approve endpoint.

## 4. Natural conversation and typography

- Normal conversation is the default. A greeting or simple answer should normally be prose, not a stack of cards.
- Mix paragraphs, headings, lists, tables and one useful card where they improve the answer. Do not force a fixed block sequence.
- Use the bundled Inter family for all response content. Use monospace for code.
- Keep source code display/copy-only in this stage. Do not execute HTML, CSS or JavaScript in the native message renderer; isolated HTML preview and file artifacts belong to a later stage.
- Keep the existing composer, attachments UI, sync/star thinking indicator, chat navigation and surrounding shell unchanged.

## 5. Trust and data consistency

- Do not render a plan, schedule, calculation or checklist as successfully persisted until its real Android tool result and IDs are returned.
- Chart values must be numeric and derived from actual inputs/calculations or trusted data. Mark illustrative values as sample.
- Interactive calculator widgets must use allowlisted local calculator IDs and registered input/output keys. Android recomputes values with its deterministic calculator engine; never execute model formulas or JavaScript.
- Citation and image URLs must be real and must pass the renderer's URL validation.
- Any local state change must be confirmed by the underlying repository before showing success.
- If an optional field is missing or malformed, degrade gracefully rather than crashing.

## 6. Acceptance checks

1. Verify every canonical type above has a renderer and fixture, including `interactive_calculator` with a supported local calculator ID.
2. Verify one mixed answer can combine prose, headings, lists, metrics, charts and cards.
3. Verify a simple greeting remains a single natural paragraph.
4. Verify unknown types do not break later blocks.
5. Verify `summaryText` and `assistant` aliases do not create duplicate visible responses.
6. Verify approvals come only from root `pendingApprovals[]`.
7. Run the Android unit, Compose/Robolectric and build tasks and report exact results.

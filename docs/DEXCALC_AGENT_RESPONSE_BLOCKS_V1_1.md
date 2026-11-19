# DexCalc Agent Response Blocks — Android Renderer Contract v1.1

**Status:** Proposed additive backend/frontend contract for Stage 1 and Stage 2  
**Schema version:** `1.1`  
**Default:** v1.0 until Android explicitly opts into v1.1  
**Backend branch:** `backend/agent-output-v1-1-stage-1-2`

## 1. Compatibility and negotiation

DexCalc v1.0 remains unchanged and is the default for every existing Android client.

An Android build may request v1.1 by sending this property in the existing `clientContext` on `POST /api/v1/agent/start`:

```json
{ "agentResponseSchemaVersion": "1.1" }
```

The backend returns `schemaVersion: "1.1"` only for that opted-in run. If the field is absent, malformed, or any value other than `"1.1"`, the backend uses the original v1.0 schema and instructions. Android must not send the opt-in until its models and renderers support all v1.1 block shapes it plans to consume.

The response envelope remains the same:

```json
{
  "schemaVersion": "1.1",
  "summaryText": "A concise fallback/accessibility summary.",
  "blocks": [],
  "continuationSuggestions": [],
  "isPartial": false,
  "partialReason": null
}
```

The current-run `structuredResponse` and backward-compatible `assistant` alias are the same response. Android renders one authoritative copy only. `summaryText` is fallback/accessibility text, not an additional visible answer when blocks are present.

## 2. Shared block rules

Every v1.1 block has:
- `id`: stable non-empty string unique within the response.
- `type`: one exact type from the catalog below.
- `fallbackText`: string or null. Use it when a client cannot render the block. It is not a second paragraph when the block renders successfully.

All JSON field names are **camelCase**. The older generic Agent Block Spec uses snake_case examples such as `fallback_text`, `base_servings`, and `timer_seconds`; those names are not the DexCalc API. Use `fallbackText`, `baseServings`, and `timerSeconds`.

Preserve block array order. Natural prose remains the default. Do not force cards, a fixed block sequence, a title, or follow-up chips into ordinary conversation. Do not repeat the same text in the prose and a card.

All objects are strict: unknown keys are not allowed. Every declared property is present; nullable fields use explicit `null`.

## 3. Block catalogue

### Existing v1.0 blocks (same fields, plus v1.1 fallbackText)

These remain exactly the same as the live v1.0 contract: `heading`, `paragraph`, `list`, `table`, `metrics`, `chart`, `calculation_card`, `plan_preview`, `schedule_preview`, `checklist`, `document_summary`, `copy_card`, `partial_result`, and `error_card`.

In v1.1, each of these also requires `fallbackText: string | null`. All their other fields retain the v1.0 JSON shapes. For complete existing block examples, see `DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md`.

### 3.1 code_block

Use for source code, commands, JSON or prompts that should be displayed and copied. This block is **display-only**; it never executes code.

```json
{
  "id": "code-1",
  "type": "code_block",
  "fallbackText": "A Kotlin code sample.",
  "title": "Example",
  "language": "kotlin",
  "fileName": null,
  "content": "fun main() { println(\"Hello\") }"
}
```

### 3.2 citation

Use only when the answer is grounded in identifiable source material. Do not invent titles, publishers, URLs or claims. A source URL is nullable and, when present, must be a valid HTTP(S) URL. The Android client must independently validate it before opening.

```json
{
  "id": "citation-1",
  "type": "citation",
  "fallbackText": "Source references are available.",
  "text": "The referenced material supports this point.",
  "sources": [
    { "id": "source-1", "title": "Official documentation", "url": "https://example.com/docs", "publisher": "Example" }
  ]
}
```

### 3.3 diagram

Use for a simple process or architecture diagram. The UI draws the supplied nodes and edges; do not pass HTML, JavaScript, SVG, Mermaid source or arbitrary drawing instructions.

```json
{
  "id": "diagram-1",
  "type": "diagram",
  "fallbackText": "A three-step process diagram.",
  "title": "Request flow",
  "nodes": [
    { "id": "request", "label": "Request", "description": null },
    { "id": "backend", "label": "Backend", "description": null },
    { "id": "result", "label": "Result", "description": null }
  ],
  "edges": [
    { "from": "request", "to": "backend", "label": null },
    { "from": "backend", "to": "result", "label": null }
  ],
  "highlightNodeId": "backend"
}
```

### 3.4 options

Use when a user needs to choose a preference. The selection is local UI state until the user presses Submit. Tapping Submit should populate/send the selected answer using the app's existing conversation flow; it must not silently perform a device/data mutation.

```json
{
  "id": "options-1",
  "type": "options",
  "fallbackText": "Choose one response style.",
  "question": "Which style do you prefer?",
  "selectionMode": "single",
  "choices": [
    { "id": "clear", "label": "Clear and simple", "description": null },
    { "id": "detailed", "label": "Detailed", "description": "More explanation and examples." }
  ],
  "minSelections": 1,
  "maxSelections": 1,
  "submitLabel": "Continue"
}
```

Allowed `selectionMode`: `single`, `multiple`, `rank`. The client must enforce min/max selection counts. Choice IDs are local to this block and are not Android action IDs.

### 3.5 draft

Use for an actual email, message, social post or other copy-ready draft. Render the chosen variant once. Copy and Edit operate on the actual body text; no message is sent automatically.

```json
{
  "id": "draft-1",
  "type": "draft",
  "fallbackText": "A draft message is ready.",
  "draftType": "email",
  "variants": [
    { "id": "default", "label": "Professional", "subject": "Project update", "body": "Hello, here is the update..." }
  ]
}
```

Allowed `draftType`: `email`, `message`, `social_post`, `other`. Subject may be null.

### 3.6 recipe

Quantities are numeric when scalable. `amountText` preserves human-readable phrases such as "to taste" and is shown when `quantity` is null. Servings are adjusted client-side using the ratio newServings/baseServings; do not change the original response object.

```json
{
  "id": "recipe-1",
  "type": "recipe",
  "fallbackText": "A recipe with ingredients and preparation steps.",
  "title": "Tomato rice",
  "baseServings": 4,
  "ingredients": [
    { "id": "rice", "name": "Rice", "quantity": 2, "unit": "cups", "amountText": "" },
    { "id": "salt", "name": "Salt", "quantity": null, "unit": null, "amountText": "to taste" }
  ],
  "steps": [
    { "id": "step-1", "title": "Prepare", "text": "Wash the rice.", "timerSeconds": null }
  ],
  "notes": null
}
```

A timer is offered only when the Android app has a real timer implementation. Never fake a running system timer.

### 3.7 map

```json
{
  "id": "map-1",
  "type": "map",
  "fallbackText": "A map of the supplied locations.",
  "title": "Selected places",
  "mode": "markers",
  "locations": [
    { "id": "place-1", "name": "Location A", "latitude": 6.45, "longitude": 3.40, "placeId": null, "note": null, "dayLabel": null }
  ],
  "travelMode": null
}
```

Allowed `mode`: `markers`, `itinerary`; `travelMode`: `walking`, `cycling`, `driving`, or null. Coordinates must be actual values supplied by a trusted Places/maps provider or by the user. Do not infer coordinates or route metrics.

### 3.8 sports

```json
{
  "id": "sports-1",
  "type": "sports",
  "fallbackText": "A sports results summary.",
  "title": "League results",
  "league": "League name",
  "asOf": "2026-11-19T10:00:00+01:00",
  "sourceName": "Verified provider",
  "sourceUrl": null,
  "games": [
    { "id": "game-1", "homeTeam": "Home", "awayTeam": "Away", "homeScore": 1, "awayScore": 0, "status": "final", "statusText": "Full time" }
  ],
  "standings": []
}
```

Scores/status/standings must come from a real current sports provider. Include the provider and as-of time. The model must not fabricate live scores or convert memory into a current result.

### 3.9 election

```json
{
  "id": "election-1",
  "type": "election",
  "fallbackText": "An election result summary.",
  "title": "Election results",
  "jurisdiction": "Jurisdiction",
  "race": "Race or constituency",
  "asOf": "2026-11-19T10:00:00+01:00",
  "sourceName": "Verified election source",
  "sourceUrl": null,
  "candidates": [
    { "id": "candidate-1", "name": "Candidate", "party": null, "votes": null, "voteShare": null, "status": "unknown" }
  ]
}
```

Use verified official or reputable election sources, state the as-of time, and do not present projections as certified results. For US results, preserve the Agent Block Spec's Associated Press source rule.

### 3.10 images

```json
{
  "id": "images-1",
  "type": "images",
  "fallbackText": "A gallery of reference images.",
  "query": "visual search description",
  "images": [
    { "id": "image-1", "url": "https://example.com/image.jpg", "altText": "Description of the image", "caption": null, "sourceName": "Verified source" }
  ]
}
```

Images must be real retrieved/generated/provided assets. URLs must be HTTP(S), and the Android client must validate before loading. Do not invent image URLs or use this block for private people.

### 3.11 connector

```json
{
  "id": "connector-1",
  "type": "connector",
  "fallbackText": "Available integrations are listed.",
  "title": "Available integrations",
  "description": "Connect an integration to continue.",
  "connectors": [
    { "id": "drive", "name": "Google Drive", "providerId": "google_drive", "reason": "The task needs a file from Drive.", "connectionState": "not_connected", "actionLabel": "Connect" }
  ]
}
```

Only list connectors present in a trusted server-side integration catalogue. The model must not invent integrations, connection states or connect actions. The Android client must route connection actions through a real supported connection flow.

## 4. Provider-backed blocks are reserved until data sources are connected

The schema defines `map`, `sports`, `election`, `images`, and `connector` so Android can implement their typed models and renderers. The current backend branch has no verified Maps/Places, sports, election, image-retrieval or connector-catalogue provider wired into the agent runtime. Therefore the runtime must not emit these blocks from model knowledge alone. They remain reserved until a server-side provider supplies trusted structured data and the backend can validate it.

No fake data, demo success, placeholder URLs, or invented provider IDs should appear in production responses. Where the required data source is unavailable, answer in ordinary prose and state the limitation.

## 5. Trust and action rules

- No `approval_card` in model-generated blocks. Approval is generated only from the trusted top-level `pendingApprovals[]` run state and the existing approval lifecycle.
- No model-supplied Android tool IDs, approval IDs, arbitrary routes or arbitrary device actions.
- `code_block` is text only. It is never executed by native rendering.
- `citation.sources[].url`, `sports.sourceUrl`, `election.sourceUrl` and `images[].url` must be valid HTTP(S) URLs. Android validates again before opening/loading.
- Map latitude must be between -90 and 90; longitude between -180 and 180. Ignore invalid locations and never invent replacements.
- Checklist changes, plans and schedules must reflect real persisted Android/backend results; never mark success optimistically.

## 6. Android model/rendering mapping

Use a sealed Kotlin model with a discriminator on `type`, and preserve the exact camelCase property names and nullability below:

| JSON type | Kotlin model (recommended) | Primary fields |
|---|---|---|
| `code_block` | `CodeBlock` | `language`, `fileName?`, `content`, `fallbackText?` |
| `citation` | `CitationBlock` | `text`, `sources[]` |
| `diagram` | `DiagramBlock` | `nodes[]`, `edges[]`, `highlightNodeId?` |
| `options` | `OptionsBlock` | `selectionMode`, `choices[]`, `minSelections?`, `maxSelections?` |
| `draft` | `DraftBlock` | `draftType`, `variants[]` |
| `recipe` | `RecipeBlock` | `baseServings`, `ingredients[]`, `steps[]` |
| `map` | `MapBlock` | `mode`, `locations[]`, `travelMode?` |
| `sports` | `SportsBlock` | `league`, `asOf`, `games[]`, `standings[]` |
| `election` | `ElectionBlock` | `jurisdiction`, `race`, `asOf`, `candidates[]` |
| `images` | `ImagesBlock` | `query`, `images[]` |
| `connector` | `ConnectorBlock` | `connectors[]` |

Every v1.1 block has a nullable `fallbackText`. Map nullable JSON values to nullable Kotlin properties. Do not change the existing composer, typing bar, attachment controls, exact sync/star icon or surrounding chat shell.

## 7. Rollout plan

1. Backend publishes the v1.1 schema and documents; default output remains v1.0.
2. AI Studio implements models/renderers against this exact v1.1 document while retaining v1.0 decoding.
3. Android tests and verifies each block. It then sends `agentResponseSchemaVersion: "1.1"` only for builds ready to consume it.
4. Backend v1.1 prompt and schema are selected only for that opted-in request.
5. Provider-backed blocks remain disabled until their actual providers and trust validation exist.

## 8. Source alignment

This contract translates the user-provided Agent Block Spec catalogue into DexCalc's existing camelCase API convention and preserves its useful typed blocks, fallback behaviour, and trust rules. Where the generic spec prescribes a fixed block order, DexCalc keeps the product decision that natural conversation and context determine ordering; cards are used only when they add clarity or interaction.

# DexCalc Agent Response Blocks — Android Renderer Contract v1.0

**Canonical source:** Android Stage 1 and Stage 2 `AgentModels.kt` and `AgentBlockRendererRegistry`.
**Schema version:** `1.0`
**Backend schema source:** `src/server/agent-response-contract.ts`
**Machine schema:** `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json`

This document is the backend-facing copy of the Android renderer contract supplied for this implementation. It preserves Android field names and examples. Do not substitute a different envelope or invent fields.

Here is the exact JSON schema that the Android app’s Moshi models (AgentModels.kt) and AgentBlockRendererRegistry expect for each renderer.

---

## 1. Top-Level Response Envelope (AgentRun & AgentStructuredResponse)

The backend can return the structured payload under run.structuredResponse (or run.assistant).

JSON

```
{
  "ok": true,
  "run": {
    "runId": "run_123",
    "conversationId": "conv_456",
    "status": "completed",
    "structuredResponse": {
      "version": "1.0",
      "mode": "answer",
      "title": "Optional Turn Title",
      "summaryText": "Short plain summary for notifications, thread previews, and fallback ONLY when blocks[] is empty.",
      "blocks": [
        // Ordered list of AgentUiBlock objects (see below)
      ],
      "continuationSuggestions": [
        {
          "id": "sug_1",
          "label": "Compare with 15-year term",
          "prompt": "Compare this loan against a 15-year term at 5.75%.",
          "iconType": "calculator"
        }
      ],
      "isPartial": false,
      "partialReason": null
    },
    "pendingApprovals": [
      // Security rule: Approval cards are ONLY rendered from here, NEVER from blocks[]
    ]
  }
}
```

### Global AgentUiBlock Base Fields

Every object inside blocks[] shares these base fields:

- id: string (required, unique per block, e.g. "blk_1")
- type: string (required, determines which renderer is invoked)
- title (or label): string? (optional section/card header)
- fallbackText (or fallback_text): string? (optional plain-text summary; rendered as a muted fallback card if type is an unknown future block type)

---

## 2. Stage 1 — Core Rich Content & Data Visualization Renderers

### 2.1 Heading (AgentHeadingBlock)

- **Accepted type**: "heading" or "h"
- **Levels**: "1" (20sp Bold), "2" (17sp Bold), "3" (15sp SemiBold)

JSON

```
{
  "id": "blk_heading_1",
  "type": "heading",
  "level": "1",
  "text": "Q4 Tax & Cashflow Breakdown"
}
```

### 2.2 Paragraph / Prose (AgentParagraphBlock)

- **Accepted type**: "paragraph", "text", or "markdown"
- **Behavior**: Splits on \n\n into separate unboxed paragraphs (10dp gap) and parses inline \*\*bold\*\*, \*italic\*, \`inline code\`, and [label]\(https\://...).
- **Tones**: "normal" (default), "muted", "positive", "warning", "critical"

JSON

```
{
  "id": "blk_para_1",
  "type": "paragraph",
  "tone": "normal",
  "text": "Your **net monthly take-home** increases by `$412.50` after adjusting withholding.\n\nSee the [IRS Withholding Estimator](https://www.irs.gov) for filing thresholds."
}
```

*(Alias fields accepted for text content: text, markdown, body, or content)*

### 2.3 List (AgentListBlock)

- **Accepted type**: "list"
- **Behavior**: Renders a 28dp rounded card with numbered circular badges (ordered: true) or green dot markers (ordered: false).

JSON

```
{
  "id": "blk_list_1",
  "type": "list",
  "title": "Action Steps",
  "ordered": true,
  "items": [
    {
      "id": "li_1",
      "text": "Max out employer 401(k) match",
      "detail": "Contributes $6,500/yr pre-tax"
    },
    {
      "id": "li_2",
      "text": "Refinance high-APR revolving balance",
      "detail": null
    }
  ]
}
```

### 2.4 Table (AgentTableBlock)

- **Accepted type**: "table"
- **Behavior**: Supports arbitrary column counts; automatically enables horizontal scroll when headers.size > 3 or cells are wide, right-aligns numeric columns, and highlights positive + deltas in #22E07A green.

JSON

```
{
  "id": "blk_table_1",
  "type": "table",
  "title": "Scenario Comparison",
  "headers": ["Scenario", "Monthly", "Total Interest", "Delta"],
  "rows": [
    ["Current 30Y", "$2,410", "$367,600", "0.0%"],
    ["Refi 15Y", "$3,120", "$161,600", "+$206,000 saved"]
  ],
  "caption": "Assumes fixed APR and no prepayment penalty."
}
```

### 2.5 Code Block (AgentCodeBlock)

- **Accepted type**: "code"
- **Behavior**: Monospace card with header bar, horizontal scroll, and clipboard Copy button. Never executes code.

**Canonical Nested Form** (or flat top-level language, content/code, fileName directly on the block):

JSON

```
{
  "id": "blk_code_1",
  "type": "code",
  "title": "Compound Interest Formula",
  "codeBlock": {
    "label": "Code block · kotlin",
    "language": "kotlin",
    "fileName": "CompoundCalc.kt",
    "content": "fun compound(principal: Double, rate: Double, years: Int): Double {\n    return principal * Math.pow(1.0 + rate, years.toDouble())\n}"
  }
}
```

### 2.6 Citation / Sources (AgentCitationBlock)

- **Accepted type**: "citation" or "cite"
- **Behavior**: Renders claim text and clickable source pills. Only opens URLs that pass strict https\:// validation (isTrustedHttpsUrl).

**Canonical Nested Form** (or flat top-level text and sources directly on the block):

JSON

```
{
  "id": "blk_cite_1",
  "type": "citation",
  "citation": {
    "text": "Conforming baseline loan limits increased to $806,500 in 2025.",
    "sources": [
      {
        "id": "src_1",
        "title": "FHFA Loan Limit Announcement",
        "url": "https://www.fhfa.gov/data",
        "domain": "fhfa.gov"
      }
    ]
  }
}
```

### 2.7 Metrics Grid (AgentMetricsBlock)

- **Accepted type**: "metrics"
- **Behavior**: 2-column metric grid where the **first item (index == 0)** renders as an inverted light hero tile (#F5F5F5 background, #0E0E0F dark text) and items with positive: true or trend: "up" render their value in #22E07A green.

JSON

```
{
  "id": "blk_metrics_1",
  "type": "metrics",
  "title": "Portfolio Snapshot",
  "metrics": [
    {
      "id": "m_1",
      "label": "Net Worth",
      "value": "$148,920",
      "unit": "USD",
      "comparison": "+$12,400 YoY",
      "trend": "up",
      "positive": true,
      "description": "Hero inverted card"
    },
    {
      "id": "m_2",
      "label": "Savings Rate",
      "value": "28.4%",
      "comparison": "+3.2% vs target",
      "trend": "up",
      "positive": true
    }
  ]
}
```

### 2.8 Chart (AgentChartBlock)

- **Accepted type**: "chart"
- **Supported chartType (or style) values**: "line", "bar", "scatter", "area", "donut"
- **Data Format**: All numeric values must be raw JSON numbers (Double). Supports either points: [{ "label", "value", "xValue", "secondaryValue" }] OR shorthand values: [120.0, 145.5, 190.0] paired with xLabels: ["Jan", "Feb", "Mar"].

JSON

```
{
  "id": "blk_chart_1",
  "type": "chart",
  "title": "Savings Trajectory",
  "description": "Projected 6-month reserve growth",
  "chart": {
    "chartType": "line",
    "headline": "$24,800 projected by June",
    "takeaway": "Staying at $1,200/mo puts you 8% ahead of target.",
    "xAxisLabel": "Month",
    "yAxisLabel": "Balance",
    "xLabels": ["Jan", "Feb", "Mar", "Apr"],
    "valuePrefix": "$",
    "valueSuffix": "",
    "legendVisible": true,
    "isSample": false,
    "series": [
      {
        "id": "s_1",
        "label": "Projected Balance",
        "points": [
          { "label": "Jan", "value": 18200.0, "xValue": 0.0 },
          { "label": "Feb", "value": 20400.0, "xValue": 1.0 },
          { "label": "Mar", "value": 22600.0, "xValue": 2.0 },
          { "label": "Apr", "value": 24800.0, "xValue": 3.0 }
        ]
      }
    ]
  }
}
```

### 2.9 Diagram / Process Flow (AgentDiagramBlock)

- **Accepted type**: "diagram" or "flow"
- **Behavior**: Renders validated nodes and directed edges, highlighting the node matching highlight.

**Canonical Nested Form** (or flat top-level nodes, edges, highlight directly on the block):

JSON

```
{
  "id": "blk_diagram_1",
  "type": "diagram",
  "title": "Paycheck Allocation Flow",
  "diagram": {
    "label": "Monthly Cashflow Routing",
    "highlight": "n2",
    "isSample": false,
    "nodes": [
      { "id": "n1", "text": "Gross Pay ($8,500)" },
      { "id": "n2", "text": "401(k) & Tax ($2,350)" },
      { "id": "n3", "text": "Net Checking ($6,150)" }
    ],
    "edges": [
      { "from": "n1", "to": "n2", "label": "Pre-tax deduction" },
      { "from": "n2", "to": "n3", "label": "Direct deposit" }
    ]
  }
}
```

---

## 3. Stage 2 — Interactive & Rich Native Cards

### 3.1 Options Card (AgentOptionsCard)

- **Accepted type**: "options" or "opts"
- **Supported select modes**: "single", "multi", "rank"
- **Behavior**: Users can select/change choices until they tap submitLabel ("Continue"), which locks the card into "Got it · ..." and sends the choice back to the conversation.

**Canonical Nested Form** (or flat top-level question, select, choices on the block):

JSON

```
{
  "id": "blk_opts_1",
  "type": "options",
  "options": {
    "question": "Which repayment strategy should we model next?",
    "select": "single",
    "choices": [
      "Avalanche (highest APR first)",
      "Snowball (smallest balance first)",
      "Hybrid 50/50 split"
    ],
    "submitLabel": "Continue"
  }
}
```

### 3.2 Draft Card (AgentDraftCard)

- **Accepted type**: "draft"
- **Supported kind values**: "email", "text", "message", "social", "other"
- **Behavior**: Multi-variant tabs, live inline Edit mode (subject + body), clipboard Copy, and system share/email intent handoff.

**Canonical Nested Form** (or flat top-level kind, subject, variants on the block):

JSON

```
{
  "id": "blk_draft_1",
  "type": "draft",
  "draft": {
    "kind": "email",
    "recipient": "payroll@company.com",
    "variants": [
      {
        "id": "var_concise",
        "label": "Concise",
        "subject": "Updated W-4 Withholding Request",
        "body": "Hi Payroll Team,\n\nPlease update my additional federal withholding to $150 per pay period effective next cycle.\n\nThanks,\nAlex"
      },
      {
        "id": "var_detailed",
        "label": "Detailed",
        "subject": "Q4 Federal Tax Withholding Adjustment",
        "body": "Hello,\n\nAttached is my revised W-4 form..."
      }
    ]
  }
}
```

### 3.3 Checklist Card (AgentChecklistBlock)

- **Accepted type**: "checklist" or "check"
- **Behavior**: Renders 26dp circular check badges (#22E07A when checked). When planId and a numeric item id correspond to a Room-persisted plan item, toggling executes plan.toggle_checklist_item and updates the UI after Room persistence succeeds.

JSON

```
{
  "id": "blk_check_1",
  "type": "checklist",
  "checklist": {
    "checklistId": "chk_tax_q4",
    "planId": "42",
    "title": "Q4 Tax Prep Checklist",
    "completedCount": 1,
    "totalCount": 2,
    "items": [
      {
        "id": "101",
        "text": "Download 1099-INT statements",
        "detail": "From high-yield savings accounts",
        "checked": true,
        "canToggle": true
      },
      {
        "id": "102",
        "text": "Submit estimated quarterly voucher",
        "detail": "Due Jan 15",
        "checked": false,
        "canToggle": true
      }
    ]
  }
}
```

### 3.4 Recipe Card (AgentRecipeCard)

- **Accepted type**: "recipe"
- **Behavior**: Interactive servings stepper (1..12) scales amount dynamically (amount \* currentServings / baseServings), and steps with timerSeconds show a timer button that checks AlarmClock.ACTION_SET_TIMER.

JSON

```
{
  "id": "blk_recipe_1",
  "type": "recipe",
  "recipe": {
    "title": "High-Protein Meal Prep Bowl",
    "baseServings": 2,
    "ingredients": [
      { "id": "ing_1", "name": "Chicken breast", "amount": 1.0, "unit": "lb" },
      { "id": "ing_2", "name": "Brown rice", "amount": 1.5, "unit": "cups" }
    ],
    "steps": [
      {
        "id": "stp_1",
        "title": "Simmer rice",
        "text": "Bring water to a boil, cover, and simmer on low heat.",
        "timerSeconds": 1200
      }
    ],
    "notes": "Estimated cost: $3.40 per serving."
  }
}
```

### 3.5 Map / Place & Itinerary Card (AgentMapCard)

- **Accepted type**: "map"
- **Supported mode values**: "markers" (uses locations[]) or "itinerary" (uses days[])
- **Behavior**: If providerConnected: false, renders an honest unavailable notice (agent_map_unavailable\_\<id>). Otherwise renders a coordinate pin Canvas preview and numbered stop rows.

JSON

```
{
  "id": "blk_map_1",
  "type": "map",
  "map": {
    "mode": "itinerary",
    "title": "Property Tour Route",
    "travelMode": "driving",
    "providerConnected": true,
    "isSample": false,
    "locations": [],
    "days": [
      {
        "id": "day_1",
        "title": "Morning Stops",
        "locations": [
          {
            "id": "loc_1",
            "name": "Downtown Credit Union",
            "lat": 37.7897,
            "lng": -122.4014,
            "distanceLabel": "0.8 mi",
            "note": "Pre-approval document pickup"
          },
          {
            "id": "loc_2",
            "name": "742 Evergreen Terrace",
            "lat": 37.7812,
            "lng": -122.4110,
            "distanceLabel": "2.1 mi",
            "note": "Open house inspection"
          }
        ]
      }
    ]
  }
}
```

### 3.6 Image Gallery Card (AgentImageGalleryCard)

- **Accepted type**: "images" or "imgs"
- **Behavior**: 2-column grid (4:3 tiles, 22dp corner radius). Loads real bitmaps from https\://, content://, or local file paths; shows an explicit "Image unavailable" state (agent_gallery_tile_failed\_\<blockId>\_\<imgId>) if a URL fails or is missing.

JSON

```
{
  "id": "blk_imgs_1",
  "type": "images",
  "imageGallery": {
    "query": "Uploaded Receipt Scans",
    "isSample": false,
    "images": [
      {
        "id": "img_1",
        "url": "https://example.com/receipt_q4.png",
        "caption": "Office equipment receipt · $349.00"
      }
    ]
  }
}
```

### 3.7 Sports Card (AgentSportsCard)

- **Accepted type**: "sports" or "score"
- **Behavior**: Renders scores and standings only when providerConnected: true or isSample: true; otherwise displays an explicit "Live sports data provider is not connected" notice.

JSON

```
{
  "id": "blk_sports_1",
  "type": "sports",
  "sports": {
    "league": "NBA",
    "asOf": "Final · Nov 18",
    "source": "Official Box Score",
    "providerConnected": true,
    "isSample": false,
    "games": [
      {
        "id": "gm_1",
        "home": "BOS",
        "away": "NYK",
        "scoreHome": 114,
        "scoreAway": 108,
        "status": "Final"
      }
    ],
    "standings": [
      { "team": "BOS", "record": "11-3", "rank": 1 },
      { "team": "NYK", "record": "9-5", "rank": 2 }
    ]
  }
}
```

### 3.8 Election Card (AgentElectionCard)

- **Accepted type**: "election" or "elect"
- **Behavior**: Renders candidate progress bars, source attribution, and "As of ..." timestamp when providerConnected: true or isSample: true; otherwise renders an explicit unavailable notice.

JSON

```
{
  "id": "blk_elect_1",
  "type": "election",
  "election": {
    "race": "Municipal Bond Measure A",
    "asOf": "Nov 18, 11:45 PM EST · 94% reporting",
    "source": "Associated Press",
    "providerConnected": true,
    "isSample": false,
    "rows": [
      { "label": "Yes (Approve Bond)", "value": 58.4, "displayValue": "58.4%", "isLeading": true },
      { "label": "No (Reject Bond)", "value": 41.6, "displayValue": "41.6%", "isLeading": false }
    ]
  }
}
```

### 3.9 Connector Recommendation Card (AgentConnectorCard)

- **Accepted type**: "connector" or "conn"
- **Behavior**: When isSupportedInApp: true, tapping navigates to Settings/Account integration. When isSupportedInApp: false, displays an "Unavailable" badge and shows "\<Name> integration is not configured in this build." on tap.

JSON

```
{
  "id": "blk_conn_1",
  "type": "connector",
  "connector": {
    "title": "Recommended Integrations",
    "options": [
      {
        "id": "conn_supabase",
        "name": "DexCalc Cloud Account",
        "reason": "Sync saved calculations and plans with your Supabase profile.",
        "actionLabel": "Open Settings",
        "isSupportedInApp": true,
        "isConnected": true
      },
      {
        "id": "conn_plaid",
        "name": "Live Bank Feed",
        "reason": "Import checking transactions automatically.",
        "actionLabel": "Unavailable",
        "isSupportedInApp": false,
        "isConnected": false
      }
    ]
  }
}
```

---


### 3.10 Interactive Calculator (AgentInteractiveCalculatorBlock)

- **Accepted type**: `interactive_calculator`
- **Purpose**: A native, adjustable calculator embedded inside the agent conversation. It is not an HTML/JavaScript widget.
- **Calculation authority**: Android must resolve `calculator.calculatorId` against its local allowlisted calculator registry and recompute results through the existing deterministic calculator engine whenever an input changes. Never use `eval`, model-provided JavaScript, or arbitrary formulas.
- **Unsupported calculator IDs**: Do not render an editable widget. Show `fallbackText` and, where available, a separate `calculation_card` action to open the existing calculator.

JSON

```json
{
  "id": "interactive-calculator-compound-growth",
  "type": "interactive_calculator",
  "title": "Compound growth",
  "fallbackText": "An interactive compound-growth calculator.",
  "calculator": {
    "calculatorId": "compound_growth",
    "calculatorTitle": "Compound growth",
    "description": "Explore how monthly contributions, rate and time affect the projected value.",
    "currencyCode": "USD",
    "inputs": [
      {
        "id": "monthlyContribution",
        "label": "Monthly",
        "control": "slider",
        "value": 300,
        "min": 50,
        "max": 2000,
        "step": 50,
        "unit": null,
        "valuePrefix": "$",
        "valueSuffix": "",
        "precision": 0
      },
      {
        "id": "annualRate",
        "label": "Rate",
        "control": "slider",
        "value": 8.5,
        "min": 1,
        "max": 15,
        "step": 0.5,
        "unit": null,
        "valuePrefix": "",
        "valueSuffix": "%",
        "precision": 1
      },
      {
        "id": "years",
        "label": "Years",
        "control": "slider",
        "value": 10,
        "min": 1,
        "max": 40,
        "step": 1,
        "unit": "years",
        "valuePrefix": "",
        "valueSuffix": "",
        "precision": 0
      }
    ],
    "result": {
      "id": "futureValue",
      "label": "Result",
      "unit": null,
      "valuePrefix": "$",
      "valueSuffix": "",
      "precision": 0
    }
  }
}
```

**Input contract**

Each input contains an app-owned key `id`, human-readable label, `control` (`slider` or `number`), default numeric value, nullable min/max/step, optional unit/prefix/suffix, and display precision. Slider bounds and step must be valid and the default value must be within bounds.

**Result contract**

The result contains an app-owned output key `id`, label, unit/prefix/suffix and precision. It intentionally contains no model-calculated result value. Android calculates the displayed result using the registered local calculator engine.

**Safety and persistence**

- The app must only accept calculator IDs and input/output keys registered locally.
- Input changes update only the widget's local state and visible output.
- Editing the widget must not write to Room, saved calculations, goals, plans or other financial records.
- A separate explicit action is required to open or save a calculation.
- If the calculator engine or any input key is unavailable, render the safe fallback instead of guessing.


## 4. Existing v1.0 DexCalc Native Cards

### 4.1 Calculation Card (AgentCalculationCard)

- **Accepted type**: "calculation_card"
- **Supported actions[].actionType**: "open_calculator", "open_saved_calculation", "open_plan", "open_schedule", "copy_text", "continue_prompt"

JSON

```
{
  "id": "blk_calc_1",
  "type": "calculation_card",
  "title": "Mortgage Payment Estimate",
  "calculation": {
    "calculatorId": "loan",
    "calculatorTitle": "Loan & Mortgage Calculator",
    "primaryLabel": "Monthly Payment",
    "primaryValue": "$2,531.42",
    "currencyCode": "USD",
    "inputsSummary": "$400,000 principal · 6.5% APR · 30 years",
    "savedCalculationId": "12",
    "supportingMetrics": [
      { "id": "sm_1", "label": "Total Interest", "value": "$511,311.20" }
    ],
    "breakdown": [
      { "label": "Principal & Interest", "value": "$2,531.42" },
      { "label": "Total of 360 Payments", "value": "$911,311.20" }
    ]
  },
  "actions": [
    {
      "id": "act_1",
      "label": "Open in Loan Calculator",
      "actionType": "open_calculator",
      "calculatorId": "loan"
    }
  ]
}
```

### 4.2 Plan Preview Card (AgentPlanPreviewCard)

- **Accepted type**: "plan_preview" or "plan"

JSON

```
{
  "id": "blk_plan_1",
  "type": "plan_preview",
  "plan": {
    "planId": "15",
    "title": "6-Month Emergency Fund",
    "planType": "savings_goal",
    "description": "Build a liquid cushion covering core monthly expenses.",
    "targetAmountFormatted": "$18,000",
    "deadlineFormatted": "Jun 30, 2027",
    "progressPercent": 65.0,
    "completedCount": 3,
    "totalCount": 5,
    "status": "active",
    "highlights": [
      "Auto-transfer $750 every payday",
      "Keep in 4.6% APY high-yield savings"
    ]
  },
  "actions": [
    {
      "id": "act_open_plan",
      "label": "Open Plan",
      "actionType": "open_plan",
      "targetId": "15"
    }
  ]
}
```

### 4.3 Schedule Preview Card (AgentSchedulePreviewCard)

- **Accepted type**: "schedule_preview", "schedule", or "sched"

JSON

```
{
  "id": "blk_sched_1",
  "type": "schedule_preview",
  "schedule": {
    "scheduleId": "88",
    "title": "Q4 Estimated Tax Payment",
    "scheduleType": "financial_date",
    "formattedDateTime": "Jan 15, 2027 · 9:00 AM",
    "timezone": "America/New_York",
    "allDay": false,
    "recurrenceSummary": "Quarterly",
    "reminderOffsetMinutes": 1440,
    "amountFormatted": "$1,240.00",
    "category": "Taxes",
    "status": "scheduled"
  },
  "actions": [
    {
      "id": "act_open_sched",
      "label": "View Reminder",
      "actionType": "open_schedule",
      "targetId": "88"
    }
  ]
}
```

### 4.4 Document Summary Card (AgentDocumentSummaryCard)

- **Accepted type**: "document_summary"

JSON

```
{
  "id": "blk_doc_1",
  "type": "document_summary",
  "document": {
    "fileName": "Closing_Disclosure_2026.pdf",
    "mimeType": "application/pdf",
    "pageCount": 5,
    "summary": "Final loan terms match the revised Loan Estimate with $0 prepayment penalty.",
    "keyFigures": [
      { "id": "kf_1", "label": "Cash to Close", "value": "$42,180.00" }
    ],
    "dates": [
      { "label": "Closing Date", "date": "Dec 1, 2026" }
    ],
    "warnings": [
      "Escrow property tax estimate may adjust after year 1 reassessment."
    ],
    "sourceReferences": [
      { "label": "Loan Terms Table", "page": 1 }
    ]
  }
}
```

### 4.5 Copy Card (AgentCopyCard)

- **Accepted type**: "copy_card" or "copy"

JSON

```
{
  "id": "blk_copy_1",
  "type": "copy_card",
  "copy": {
    "label": "Amortization Summary",
    "text": "Loan: $400,000 | 6.5% APR | 30Y | Monthly: $2,531.42",
    "contentType": "plain_text",
    "message": "Copied to clipboard"
  }
}
```

### 4.6 Partial Result & Error Cards (AgentPartialResultCard, AgentErrorCard)

- **Partial Result type**: "partial_result", "partial", or "warning"
- **Error Card type**: "error_card" or "error"

JSON

```
{
  "id": "blk_partial_1",
  "type": "partial_result",
  "partial": {
    "message": "Calculated federal tax, but state tax requires your filing state.",
    "reason": "Missing state jurisdiction",
    "missingInformation": ["State of residence", "Local city tax status"],
    "canRetry": true,
    "retryLabel": "Provide State"
  }
}
```

JSON

```
{
  "id": "blk_err_1",
  "type": "error_card",
  "error": {
    "code": "TOOL_TIMEOUT",
    "message": "Unable to read attachment pages.",
    "recoverable": true,
    "retryLabel": "Retry"
  }
}
```

---

## 5. Approval Requests (AgentApprovalCard — Top-Level pendingApprovals[] Only)

Any block inside blocks[] with type: "approval" or "approval_card" is **ignored** for security. Destructive or sensitive tool approvals are rendered exclusively from run.pendingApprovals[]:

JSON

```
{
  "approvalId": "appr_99",
  "runId": "run_123",
  "title": "Delete Saved Plan?",
  "description": "This will permanently delete your '2025 Vacation Fund' plan and its 6 checklist items.",
  "impactSummary": "Removes 1 plan and 6 checklist items from local storage",
  "riskClassification": "DESTRUCTIVE_OR_SENSITIVE",
  "confirmLabel": "Delete Plan",
  "declineLabel": "Cancel",
  "toolRequest": {
    "requestId": "req_99",
    "toolCallId": "call_99",
    "toolId": "plan.delete",
    "arguments": { "planId": 15 },
    "requiresApproval": true
  }
}
```


## 6. Stage 3 — Website previews and downloadable artifacts

The original v1 contract introduced two legacy artifact blocks while retaining the existing `version: "1.0"` envelope. They remain accepted for backward compatibility with existing Android builds. **New agent output should use the canonical `website`, `download` and `bundle` blocks defined in section 12.**

### 6.1 Legacy Website Preview (`website_preview`)

Compatibility only: older clients may still return source files in `website.files[]`. Backend materialization stores them in private Supabase Storage, creates a source ZIP, and replaces source contents in the persisted chat response with artifact metadata. For new output, use the top-level canonical `website` block from section 12.

Model input shape:

```json
{
  "id": "blk_website_1",
  "type": "website_preview",
  "title": "Business landing page",
  "fallbackText": "A responsive landing page is ready to preview.",
  "website": {
    "title": "Northstar Advisory",
    "description": "A polished business landing page.",
    "entryFile": "index.html",
    "files": [
      {
        "path": "index.html",
        "contentType": "text/html",
        "content": "<!doctype html><html><head><style>body{font-family:Arial}</style></head><body><h1>Northstar</h1></body></html>"
      },
      {
        "path": "README.md",
        "contentType": "text/markdown",
        "content": "# Northstar Advisory"
      }
    ],
    "artifactId": null,
    "fileCount": 0,
    "previewUrl": null,
    "downloadUrl": null,
    "downloadExpiresInSeconds": 0
  }
}
```

After backend materialization, the actual response stored and returned to Android has the same shape but:
- `website.files` is an empty array; raw source is stored privately, not copied into chat history.
- `artifactId` is the persistent owner-scoped artifact UUID.
- `fileCount` is the number of source files stored.
- `previewUrl` is a short-lived signed Vercel preview URL (10 minutes).
- `downloadUrl` is a short-lived Supabase signed URL for the ZIP source bundle (60 minutes).
- `downloadExpiresInSeconds` is 3600.

The entry HTML must be self-contained (inline CSS and JavaScript) for the in-app sandbox preview. Companion source files are retained in the ZIP.

### 6.2 Legacy Downloadable File (`file_artifact`)

Compatibility only: existing clients may still return the nested `file_artifact` shape below. New output should use the canonical top-level `download` block from section 12.

Model input shape:

```json
{
  "id": "blk_file_1",
  "type": "file_artifact",
  "title": "Downloadable business brief",
  "fallbackText": "Your Markdown file is ready to download.",
  "file": {
    "title": "Business brief",
    "description": "A concise project brief.",
    "fileName": "business-brief.md",
    "contentType": "text/markdown",
    "content": "# Business brief\\n\\nProject overview...",
    "artifactId": null,
    "downloadUrl": null,
    "byteSize": 0,
    "downloadExpiresInSeconds": 0
  }
}
```

After backend materialization the stored response has `file.content = ""`, a persistent `artifactId`, a short-lived `downloadUrl`, the actual `byteSize`, and `downloadExpiresInSeconds = 3600`.

Supported generated text MIME types are listed in `src/server/agent-artifacts.ts`. Source files are currently capped at 1 MiB each; a website project is capped at 12 files and 2 MiB total.

### 6.3 Artifact endpoints

- `POST /api/v1/agent/artifacts/resolve` — authenticated. Request: `{ "artifactId": "<uuid>" }`. Returns a refreshed download URL and (for websites) a fresh preview URL.
- `GET /api/v1/agent/artifacts/preview?artifactId=<uuid>&token=<short-lived-token>` — signed capability URL used by Android WebView. No user bearer token is embedded in the WebView URL.
- Website preview responses use a restrictive Content Security Policy, no native JavaScript bridge, no network fetch/connect, no form submission, no object embeds, and no iframe embedding. Images/styles may load over HTTPS or data URLs. Inline page JavaScript is permitted; arbitrary remote scripts are not.
- The ZIP download is private and time-limited. Android should refresh it through the authenticated resolve endpoint after expiry.
- Artifacts are tied to an authenticated user, conversation thread, originating run, and response block. They are not public website deployments.

### 6.4 Android presentation contract

Render `website_preview` as a compact native artifact card with title, short description, file count and two primary actions: **Preview** and **Download source ZIP**. Preview opens an approximately 90%-height full-screen sheet with a dedicated WebView and visible close/reload controls. Download uses Android's download mechanism and a refreshed signed URL. Render `file_artifact` as a file card with file name, type, size and **Download**.

Security requirements for the Android WebView:
- Use a dedicated WebView instance for previews. Do not reuse a WebView with application authenticated content.
- Do not expose `addJavascriptInterface` or any native bridge.
- Disable file access, content access, file URL access, universal file URL access, popups and automatic window opening.
- Enable Safe Browsing where available.
- Keep mixed content disabled.
- Intercept navigations: internal artifact preview navigation is allowed; external links require explicit external-browser handoff.
- Do not inject Supabase or app bearer tokens into page JavaScript or local storage.
- Do not assume the remote HTML is trusted. CSP is enforced by the backend preview endpoint as an additional boundary.

If the preview token has expired, call the authenticated resolve endpoint and reload with the new URL. Never persist the signed URL as permanent artifact identity; persist only `artifactId`.

## Backend compatibility notes

- The API returns the structured response under the root `structuredResponse` field and keeps `assistant` as a legacy alias. The structured response includes `version: "1.0"`, `mode`, `title`, `summaryText`, `blocks`, `continuationSuggestions`, `isPartial`, and `partialReason`.
- The backend also emits `schemaVersion: "1.0"` and `continuationChips` as additive compatibility aliases for older Android builds.
- Approval requests remain in the trusted root `pendingApprovals[]` run envelope. The model cannot create approval cards inside `blocks[]`.
- Code blocks display source text only in this stage. They do not execute HTML, CSS or JavaScript. Website preview and downloadable artifacts belong to the later artifact stage.
- Never show `summaryText` as a second visible answer when `blocks[]` already contains rendered content.

## 7. Expanded visualization and artifact rendering refinements

These additions are backward-compatible extensions to the existing `chart`, `diagram`, `website_preview`, and `file_artifact` blocks. Existing required fields remain present. New fields are required by the strict v1.0 schema but may carry neutral values (for example, nullable node coordinates) so Android can add the richer renderer incrementally.

### 7.1 Interactive charts

The existing chart fields remain: `chartType`, axes, prefix/suffix, legend visibility, series and numeric points, headline, takeaway, xLabels and isSample. New fields:

- `lineStyle`: `straight`, `smooth` or `step`.
- `showPointMarkers` and `showAreaFill` control visual affordances.
- `interaction.inspectable`: allow touch inspection of a point and its value.
- `interaction.showStatistics`: renderer derives High, Low, Average and Change from the currently visible numeric data.
- `interaction.showRangeSelector`: render selectable time ranges where labels/data support them.
- `interaction.allowDataEditing`: permit editing only the chart's in-memory visualization; it must never write back to saved financial records or calculations.
- `interaction.rangeOptions` and `defaultRange`: use only `1M`, `3M`, `6M`, `12M` and `ALL`; options must be supported by the number and order of points.

Preserve raw numbers in `series[].points[].value`. The renderer computes statistics; the model must not invent them. A chart may contain multiple series. Use `isSample: true` whenever data is illustrative.

### 7.2 Structured interactive diagrams

The existing `diagram.label`, `highlight`, `isSample`, `nodes` and `edges` are retained. New fields:

- `layout.direction`: `LR`, `TB` or `AUTO`; `spacing`: compact, comfortable or spacious; `allowPanZoom` and `showMiniMap` configure canvas interaction.
- `groups[]`: logical swimlanes/sections with id, label, description, tone and nodeIds.
- Each node retains id/text and adds description, groupId, category, status, x/y normalized coordinates (or null for auto-layout), and a semantic icon name (or null).
- Each edge retains from/to/label and adds directed, relation and status. Relations include flow, dependency, conditional, feedback, association and sequence.

The Android renderer should auto-layout nodes when x/y are null, draw clear directional connectors and arrowheads, support node selection and a detail panel, and expose fit, zoom and pan. Coordinates, when supplied, are normalized from 0 to 1000. Node and edge status should be visually restrained and semantic; avoid turning every node into a colored badge.

### 7.3 Website preview and file artifact naming

This backend's canonical Android response types remain `website_preview` and `file_artifact`. They map to the Agent Block Spec's conceptual `website` and `download/bundle` families respectively. A website preview persists a private project and provides a short-lived preview URL plus a source ZIP download URL. A single downloadable file uses `file_artifact`. Do not change the persisted artifact identity or API endpoints as part of a visual refinement.

The existing API surface is:

- `GET /api/v1/agent/artifacts/preview?artifactId=...&token=...` — short-lived capability URL for isolated HTML preview.
- `POST /api/v1/agent/artifacts/resolve` — authenticated refresh of preview/download links from a persistent artifactId.
- The website's `downloadUrl` — time-limited source ZIP link returned by artifact materialization/resolve.

Signed URLs are ephemeral. Persist `artifactId`, not signed URL strings. The HTML preview must remain isolated from app credentials and local device files.


## 4.16 Action buttons

`action_buttons` is a standalone block with `id`, `type`, nullable `title`, nullable `fallbackText` and an `actions` array. Each action uses canonical `kind`, `targetId`, `prompt`, `isPrimary` and nullable `copyText`. The adapter caps the array at three and converts `kind` to Android's `actionType`. The six allowed kinds are `open_plan`, `open_schedule`, `open_calculator`, `open_saved_calculation`, `copy_text` and `continue_prompt`.

## 4.17 Document reference

`document_reference` contains `documentReference` with `resourceType` (`upload` or `artifact`), nullable `artifactId`, `uploadId`, `title`, `fileName`, `mimeType`, `sizeBytes`, `pageCount`, `subtitle`, `description`, `excerpt`, `section`, `page` and `createdAt`. The ID must come from the attachment manifest or a materialized artifact; exactly one of `artifactId` and `uploadId` is populated.

## 4.18 Interactive calculator fixed inputs

The canonical `calculator.fixedInputs` array contains `{key,value}` entries with string values for constant calculator arguments. Widget input IDs must match the registered `calc.run` keys for that calculator. Unsupported input IDs are removed before the wire response is built.

## 5.1 Continuation suggestion icon types

The `iconType` enum is `sparkle`, `calendar`, `document`, `trend`, `target`, `calculator`, `plan`, `chart`, `check`, `copy`, `file`, `refresh`, `alert`, or `null`.


### Download block format/sourceFormat

The v1.2 canonical `download` block retains its existing source fields and adds required `format` and `sourceFormat` enums:

| `format` | `sourceFormat` |
| --- | --- |
| `pdf` | `markdown` |
| `md` | `markdown` |
| `txt` | `plain` |
| `csv` | `csv` |
| `json` | `json` |
| `html` | `html` |
| `docx` | `markdown` |
| `xlsx` | `sheets_json` |
| `pptx` | `slides_json` (Phase 2b; not enabled by the current converter) |

The model places full UTF-8 source text in `content`; it must not generate or attach binary file bytes. The backend chooses the final MIME type from `format`, validates the source pairing, converts DOCX/XLSX, stores the binary file privately, retains `source_content` and returns the materialized file fields in the Android wire DTO. Any conversion failure becomes an `error_card`.

---
id: financial-planning
name: Financial Planning
version: 0.4.0
description: Build and manage measurable financial plans from user-stated goals, constraints and verified app data.
routes: [plan]
triggers: [financial plan, savings goal, milestone, action plan, budget plan, savings plan, goal]
requires_tools: [plan.list, plan.get_detail]
requires_context: [defaultCurrency]
allowed_tools: [plan.list, plan.get_detail, plan.create, plan.rename, plan.add_note, plan.add_checklist, plan.add_checklist_item, plan.toggle_checklist_item, plan.add_task, plan.toggle_task, plan.add_metric, plan.archive, plan.delete, calc.list, calc.get_schema, calc.run, calc.save, calc.attach_to_plan]
allowed_blocks: [paragraph, plan_preview, checklist, metrics]
prompt_modules: []
token_budget: 1600
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Explain options, constraints or a recommendation | paragraph |
| Show an existing or newly confirmed saved plan | plan_preview |
| Give the user an actionable, trackable task set | checklist |
| Highlight several plan targets or progress values | metrics |

## 2. When not to use it

Do not emit plan_preview for a plan that has not been returned by Android. Do not fabricate plan IDs, balances, progress or deadlines. Do not create or edit a plan just because the user asks for an explanation. Do not use a checklist card for a simple explanatory list.

## 3. Field-by-field rules

- Start with the user's stated goal, timeframe, income/constraints and currency. Use actual device data only when returned by tools.
- Inspect existing plans using plan.list/get_detail before creating another.
- `planId`, `checklistId` and other IDs must be exact IDs returned by Android. Never invent them.
- `progressPercent` is on a 0–100 scale, not 0–1. `completedCount` cannot exceed `totalCount`.
- `targetAmountFormatted` and `deadlineFormatted` must match the actual plan and app locale/currency. Null if unknown.
- A checklist item has text, optional detail, checked and canToggle fields; only allow toggles for real item IDs.
- Metrics use human-readable values, exact units and a trend derived from comparable data. Do not infer a positive trend merely because a value is larger.
- Writes require explicit user instructions and successful Android tool results.

## 4. Canonical shape examples

These are shape examples only. Never reuse the sample plan names, IDs, target values or metrics.

<!-- canonical-example:paragraph -->
```json
{
  "id": "shape-paragraph",
  "type": "paragraph",
  "text": "A concise example explanation.",
  "tone": "normal",
  "title": "paragraph example",
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:plan_preview -->
```json
{
  "id": "shape-plan_preview",
  "type": "plan_preview",
  "title": "plan preview example",
  "plan": {
    "planId": "00000000-0000-4000-8000-000000000001",
    "title": "Example savings plan",
    "planType": "SAVINGS",
    "description": "Shape-only example.",
    "targetAmountFormatted": "₦10,000",
    "deadlineFormatted": "Example date",
    "progressPercent": 0,
    "completedCount": 0,
    "totalCount": 1,
    "status": "active",
    "highlights": [
      "Illustrative milestone"
    ]
  },
  "actions": [],
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:checklist -->
```json
{
  "id": "shape-checklist",
  "type": "checklist",
  "title": "checklist example",
  "checklist": {
    "checklistId": "00000000-0000-4000-8000-000000000003",
    "planId": null,
    "title": "Example checklist",
    "completedCount": 0,
    "totalCount": 1,
    "items": [
      {
        "id": "check-example",
        "text": "Example task",
        "detail": null,
        "checked": false,
        "canToggle": false
      }
    ]
  },
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:metrics -->
```json
{
  "id": "shape-metrics",
  "type": "metrics",
  "title": "metrics example",
  "metrics": [
    {
      "id": "metric-example",
      "label": "Example metric",
      "value": "12",
      "unit": "units",
      "comparison": null,
      "trend": "unknown",
      "description": null,
      "positive": false
    }
  ],
  "fallbackText": "Shape-only example; replace with verified content."
}
```

## 5. Failure behaviour

If the user's target, date or currency is materially unclear, ask one question. If current plan data is unavailable, explain that and provide a clearly labeled planning outline in prose rather than fabricating a saved plan.

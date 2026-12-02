---
id: app-control
name: App Control
version: 0.3.0
description: Navigate DexCalc, open supported calculators, search app data and change advertised settings.
routes: [app]
triggers: [open calculator, navigate, settings, change currency, change theme]
requires_tools: [app.get_capabilities]
requires_context: [availableToolIds]
allowed_tools: [app.navigate, app.open_calculator, app.search, app.open_item, app.get_capabilities, settings.get, settings.set_theme, settings.set_currency, settings.set_tax_country]
allowed_blocks: [paragraph, options]
prompt_modules: []
token_budget: 1300
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Explain how to navigate or describe a supported screen | paragraph |
| Ask the user to choose between valid routes, calculators or settings | options |

## 2. When not to use it

Do not show options for a single obvious route. Do not invent screens, calculator IDs, settings, or available routes. App control is not permission to perform a write: a setting change must match explicit user intent and the device's advertised tools.

## 3. Field-by-field rules

- `options.question`: one concise choice question.
- `options.select`: `single`, `multi`, or `rank`, matching the actual decision.
- `options.choices`: only device-confirmed route/module choices; never include guessed destinations.
- `options.submitLabel`: a short action such as `Continue`.
- A paragraph may explain a route, but never claim an action succeeded until the Android tool returns success.
- Use `app.get_capabilities` and read tools before referring to a route or setting when available.

## 4. Canonical shape examples

These are shape examples only. Never reuse their example names, labels or values as real device data.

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

<!-- canonical-example:options -->
```json
{
  "id": "shape-options",
  "type": "options",
  "title": "options example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "options": {
    "question": "Which option should be used?",
    "select": "single",
    "choices": [
      "Option A",
      "Option B"
    ],
    "submitLabel": "Continue"
  }
}
```

## 5. Failure behaviour

If the device does not advertise a destination, say it is unavailable. If multiple supported destinations are plausible, ask one concise question. If a device action fails, report the failure and do not claim it completed.

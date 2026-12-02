---
id: native-content
name: Native Content Cards
version: 0.2.0
description: Compose editable drafts, recipes, verified maps, image galleries and honest native data cards using trusted context.
routes: [chat, visual, app]
triggers: [draft, email, e-mail, write a message, message to, social post, caption, recipe, meal, ingredients, map, itinerary, locations, image gallery, images, sports, scores, standings, election, polling, connector, integration, action buttons]
requires_tools: []
requires_context: []
allowed_tools: []
allowed_blocks: [paragraph, draft, recipe, map, images, sports, election, connector, action_buttons, document_reference]
prompt_modules: []
token_budget: 1800
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Context or caveat for a card | paragraph |
| Requested email, message or social copy | draft |
| Requested recipe | recipe |
| Verified locations or itinerary | map |
| A gallery with real image URLs | images |
| Live or supplied sports results | sports |
| Current election/race data | election |
| Actual DexCalc module/integration choices | connector |
| One or more safe native actions | action_buttons |
| Open a known upload or stored artifact | document_reference |

## 2. When not to use it

Do not invent live sports/election information, provider connections, map coordinates, place names, image URLs, IDs or integration support. Do not emit gallery placeholders as real images. Do not add a map to a general explanation. Drafts are never sent automatically. Action buttons do not execute until the user taps them.

## 3. Field-by-field rules

- draft: `kind` is email/text/message/social/other; include 1–3 distinct variants, each with unique id, label, optional subject and complete body. Recipient only when supplied.
- recipe: baseServings is a positive integer; ingredient amounts are numbers with explicit units; steps are ordered and complete. Do not invent nutrition or medical benefits.
- map: use only trusted coordinates or locations supplied by the user/tool. `providerConnected` is false unless a real provider is connected. Sample maps must set isSample true and must not masquerade as real journeys.
- images: every URL must be a verified HTTPS image URL. Set isSample true only for clearly illustrative content.
- sports/election: set providerConnected true only with real connected-provider data; source and asOf must identify the returned data. With no provider, use unavailable state, false and empty data rather than invented results.
- connector: list only actual DexCalc modules; `isSupportedInApp` and `isConnected` are separate facts.
- action_buttons: no more than three; use finite kinds open_plan, open_schedule, open_calculator, open_saved_calculation, copy_text, continue_prompt. Provide `copyText` for copy_text; exact IDs for open_*; continue_prompt only fills the composer and does not send.
- document_reference: use only a manifest uploadId or backend-created artifactId; exactly one is non-null.

## 4. Canonical shape examples

These are shape examples only. All IDs, labels, coordinates, URLs, names and values are placeholders. Never reuse them as actual data.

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

<!-- canonical-example:draft -->
```json
{
  "id": "shape-draft",
  "type": "draft",
  "title": "draft example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "draft": {
    "kind": "email",
    "recipient": null,
    "variants": [
      {
        "id": "variant-example",
        "label": "Professional",
        "subject": "Example subject",
        "body": "Example draft text."
      }
    ]
  }
}
```

<!-- canonical-example:recipe -->
```json
{
  "id": "shape-recipe",
  "type": "recipe",
  "title": "recipe example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "recipe": {
    "title": "Example recipe",
    "baseServings": 2,
    "ingredients": [
      {
        "id": "ingredient-example",
        "name": "Example ingredient",
        "amount": 1,
        "unit": "cup"
      }
    ],
    "steps": [
      {
        "id": "step-example",
        "title": "Prepare",
        "text": "Example instruction.",
        "timerSeconds": null
      }
    ],
    "notes": "Shape only; replace with verified recipe details."
  }
}
```

<!-- canonical-example:map -->
```json
{
  "id": "shape-map",
  "type": "map",
  "title": "map example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "map": {
    "mode": "markers",
    "title": "Illustrative location",
    "travelMode": null,
    "providerConnected": false,
    "isSample": true,
    "locations": [
      {
        "id": "location-example",
        "name": "Example location",
        "lat": 0,
        "lng": 0,
        "distanceLabel": null,
        "note": "Placeholder coordinates; never use as a real location."
      }
    ],
    "days": []
  }
}
```

<!-- canonical-example:images -->
```json
{
  "id": "shape-images",
  "type": "images",
  "title": "images example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "imageGallery": {
    "query": "Example image search",
    "isSample": true,
    "images": [
      {
        "id": "image-example",
        "url": "https://example.invalid/sample.png",
        "caption": "Placeholder only; replace with a verified image URL."
      }
    ]
  }
}
```

<!-- canonical-example:sports -->
```json
{
  "id": "shape-sports",
  "type": "sports",
  "title": "sports example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "sports": {
    "league": "Example league",
    "asOf": "Example timestamp",
    "source": "sample",
    "providerConnected": false,
    "isSample": true,
    "games": [],
    "standings": [
      {
        "team": "Example team",
        "record": "0-0",
        "rank": 1
      }
    ]
  }
}
```

<!-- canonical-example:election -->
```json
{
  "id": "shape-election",
  "type": "election",
  "title": "election example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "election": {
    "race": "Example race",
    "asOf": "Example timestamp",
    "source": "sample",
    "providerConnected": false,
    "isSample": true,
    "rows": [
      {
        "label": "Example candidate",
        "value": 0,
        "displayValue": "Sample only",
        "isLeading": false
      }
    ]
  }
}
```

<!-- canonical-example:connector -->
```json
{
  "id": "shape-connector",
  "type": "connector",
  "title": "connector example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "connector": {
    "title": "Available modules",
    "options": [
      {
        "id": "example-module",
        "name": "Example module",
        "reason": "Illustrative local module.",
        "actionLabel": null,
        "isSupportedInApp": false,
        "isConnected": false
      }
    ]
  }
}
```

<!-- canonical-example:action_buttons -->
```json
{
  "id": "shape-action_buttons",
  "type": "action_buttons",
  "title": "action buttons example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "actions": [
    {
      "id": "action-example",
      "label": "Copy example",
      "kind": "copy_text",
      "targetId": null,
      "prompt": null,
      "isPrimary": true,
      "copyText": "Example text"
    }
  ]
}
```

<!-- canonical-example:document_reference -->
```json
{
  "id": "shape-document_reference",
  "type": "document_reference",
  "title": "document reference example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "documentReference": {
    "resourceType": "upload",
    "artifactId": null,
    "uploadId": "00000000-0000-4000-8000-000000000004",
    "title": "Example source",
    "fileName": "example.pdf",
    "mimeType": "application/pdf",
    "sizeBytes": 1024,
    "pageCount": 1,
    "subtitle": null,
    "description": "Shape only; never reuse this placeholder ID.",
    "excerpt": null,
    "section": null,
    "page": null,
    "createdAt": null
  }
}
```

## 5. Failure behaviour

If verified data is unavailable, answer in prose or return an honest unavailable state. Ask one concise question when a required detail is missing. Never imply that a draft was sent, a button was executed, or a provider is connected when it is not.

Canonical machine-checked examples (shape only; replace every value with verified data):
EXAMPLE draft: {"id":"shape-draft","type":"draft","title":"draft example","fallbackText":"Shape-only example; replace with verified content.","draft":{"kind":"email","recipient":null,"variants":[{"id":"variant-example","label":"Professional","subject":"Example subject","body":"Example draft text."}]}}
EXAMPLE recipe: {"id":"shape-recipe","type":"recipe","title":"recipe example","fallbackText":"Shape-only example; replace with verified content.","recipe":{"title":"Example recipe","baseServings":2,"ingredients":[{"id":"ingredient-example","name":"Example ingredient","amount":1,"unit":"cup"}],"steps":[{"id":"step-example","title":"Prepare","text":"Example instruction.","timerSeconds":null}],"notes":"Shape only; replace with verified recipe details."}}
EXAMPLE action_buttons: {"id":"shape-action_buttons","type":"action_buttons","title":"action buttons example","fallbackText":"Shape-only example; replace with verified content.","actions":[{"id":"action-example","label":"Copy example","kind":"copy_text","targetId":null,"prompt":null,"isPrimary":true,"copyText":"Example text"}]}

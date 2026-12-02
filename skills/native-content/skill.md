---
id: native-content
name: Native Content Cards
version: 0.2.0
description: Compose editable drafts, recipes, maps, image galleries and honest native data cards using only verified context.
routes: [chat, visual, app]
triggers: [draft, email, e-mail, write a message, message to, social post, caption, recipe, meal, ingredients, map, itinerary, locations, image gallery, images, sports, scores, standings, election, polling, connector, integration, action buttons]
requires_tools: []
requires_context: []
allowed_tools: []
allowed_blocks: [paragraph, draft, recipe, map, images, sports, election, connector, action_buttons, document_reference]
prompt_modules: []
token_budget: 1200
---
Use a native card only when it fits the request better than prose, and never fake data to fill one. This skill grants renderer access only, not Android tools, web search or third-party integrations.

Choose by intent:
- Email, message, social post or caption to send: draft with one to three genuinely different variants (for example friendly and firm). Never put it in a table and never claim it was sent. Keep recipient null unless the user gave one, and keep the subject only for email. Use clear placeholders such as [Client name] for details you do not have. Use copy_card only for other reusable text such as a story, script, bio or template.
- Recipe or meal: recipe with consistent amounts and steps, and a timerSeconds for steps that wait. Do not invent nutrition or health claims.
- Places and directions: map only with locations and coordinates supplied by the user or a trusted tool. Never invent coordinates, distances or place IDs. Otherwise answer in prose.
- Images: images only with real HTTPS URLs supplied by the user or a trusted source. Otherwise do not emit the block.
- Scores, standings, election results: sports or election only with real provider data. Set providerConnected=true only when a real provider supplied it. If none is connected, return the unavailable state with empty data and providerConnected=false. Mark illustrative data isSample=true and label it.
- Connectors: connector lists only actual DexCalc modules advertised by the device (isSupportedInApp=true only for a confirmed local module).
- action_buttons: only the six types open_plan, open_schedule, open_calculator, open_saved_calculation, copy_text and continue_prompt, at most three, each with its exact target or content. continue_prompt only fills the composer.
Open with one short sentence, then the card.

Shape examples (structure only; never copy their words):
EXAMPLE draft: {"id":"draft_1","type":"draft","title":"Invoice reminder","fallbackText":null,"draft":{"kind":"email","recipient":null,"variants":[{"id":"v1","label":"Friendly","subject":"Reminder: invoice due","body":"Hi,\n\nA quick reminder about the invoice."}]}}
EXAMPLE recipe: {"id":"recipe_1","type":"recipe","title":"Jollof rice","fallbackText":null,"recipe":{"title":"Jollof rice","baseServings":4,"ingredients":[{"id":"i1","name":"Rice","amount":2,"unit":"cup"}],"steps":[{"id":"s1","title":"Cook","text":"Simmer until tender.","timerSeconds":1200}],"notes":null}}

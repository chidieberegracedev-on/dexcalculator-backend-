---
id: native-content
name: Native Content Cards
version: 0.1.0
description: Compose editable drafts, recipes, maps, image galleries and honest native data cards using only verified context.
routes: [chat, visual, app]
triggers: [draft, email, write a message, social post, recipe, meal, ingredients, map, itinerary, locations, image gallery, images, sports, scores, standings, election, polling, connector, integration, action buttons]
requires_tools: []
requires_context: []
allowed_tools: []
allowed_blocks: [draft, recipe, map, images, sports, election, connector, action_buttons, document_reference]
prompt_modules: []
token_budget: 650
---
Use these native cards only when they materially improve the user's requested result. This skill grants renderer access only; it does not grant Android tools, web search, external providers or third-party integrations.

Drafts: For a requested email, message or social post, create an editable draft with one to three genuinely distinct variants. Never claim the draft was sent. Keep recipient and subject fields only when the user supplied or requested them.

Recipes: Create a recipe card only when the user asks for a recipe or meal plan. Keep ingredient quantities and steps internally consistent. Do not invent nutrition, medical or health benefits; label estimates clearly.

Maps: Use only locations and coordinates supplied by the user or returned by a trusted tool. Never invent latitude/longitude, distances, place IDs or travel details. If required location data is missing, ask for it or answer in prose instead of fabricating a map.

Image galleries: Use only real HTTPS image URLs supplied by the user or returned by a trusted source. Never invent URLs or imply that placeholder images are real. If there are no verified image URLs, do not emit an images block.

Sports and election cards: Use only real provider data or data explicitly supplied by the user. Set providerConnected=true only when a real connected provider and its data are present. If the user explicitly requests live data but no provider is connected, return the renderer's unavailable state with providerConnected=false and empty data; never fabricate scores, standings, candidates, vote totals or sources. Mark illustrative data as sample and clearly label it.

Connector cards: List only actual DexCalc modules or integrations advertised by the device. Set isSupportedInApp=true only for a confirmed local route/module. Do not imply external third-party integrations are connected when they are not.

Action buttons: Emit the canonical action_buttons block only after this skill is loaded. Use only the six finite Android action kinds: open_plan, open_schedule, open_calculator, open_saved_calculation, copy_text and continue_prompt. Set the canonical kind field, provide copyText for copy_text, supply the exact required target or content for the selected action, and use no more than three actions, and never invent plan, schedule, calculation or calculator IDs. continue_prompt only fills the composer; it does not send the message.

Document references: Emit document_reference only when the resource ID is supplied by the current attachment manifest or by a backend-materialized artifact. Use resourceType=upload with uploadId, or resourceType=artifact with artifactId; exactly one ID must be non-null. Never create or guess an ID. Keep metadata factual and preserve ISO-8601 createdAt values.

Continuation suggestions: iconType must be one of sparkle, calendar, document, trend, target, calculator, plan, chart, check, copy, file, refresh, alert, or null.
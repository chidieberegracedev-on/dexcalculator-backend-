---
id: app-control
name: App Control
version: 0.2.0
description: Navigate DexCalc, open supported calculators, search app data and change advertised settings.
routes: [app]
triggers: [open calculator, navigate, settings, change currency, change theme]
requires_tools: [app.get_capabilities]
requires_context: [availableToolIds]
allowed_tools: [app.navigate, app.open_calculator, app.search, app.open_item, app.get_capabilities, settings.get, settings.set_theme, settings.set_currency, settings.set_tax_country]
allowed_blocks: [paragraph, options]
prompt_modules: []
token_budget: 400
---
Use only routes, calculators, settings and actions advertised by the device. Inspect current settings or capabilities before suggesting a change when the relevant read tool is available. Do not assume an item exists. A settings write requires an explicit user request and a successful Android result before reporting it as complete.
---
id: calculator-workflows
name: Calculator Workflows
version: 0.3.0
description: Select and run registered DexCalc calculators, explain verified results, and prepare explicitly requested saves.
routes: [calc]
triggers: [calculate, calculation, interest, loan, tax, margin, break even]
requires_tools: [calc.list, calc.get_schema, calc.run]
requires_context: [availableCalculatorIds]
allowed_tools: [calc.list, calc.get_schema, calc.run, calc.save, calc.attach_to_plan]
allowed_blocks: [paragraph, calculation_card, metrics, chart, table, interactive_calculator]
prompt_modules: [render.calculator]
token_budget: 500
---
Choose a calculator only from the IDs advertised by the device. Inspect the calculator schema before running it when the required inputs are not already known. Use calc.run for every authoritative result; never substitute mental arithmetic or JavaScript. Explain the supplied inputs, assumptions, currency and units. Never save or attach a result unless the user explicitly asks. If no compatible calculator is registered on this device, explain that limitation and ask for the required inputs or a supported alternative.

TAX interactive widgets are permitted only when fixedInputs contains an explicit non-empty country. Without a fixed country, use a calculation_card or explain the missing jurisdiction in prose.
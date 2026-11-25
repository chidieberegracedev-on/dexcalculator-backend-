---
id: financial-planning
name: Financial Planning
version: 0.3.0
description: Build practical financial plans from user-stated goals, constraints, calculations and app data.
routes: [plan]
triggers: [financial plan, savings goal, milestone, action plan, budget plan]
requires_tools: [plan.list, plan.get_detail]
requires_context: [defaultCurrency]
allowed_tools: [plan.list, plan.get_detail, plan.create, plan.rename, plan.add_note, plan.add_checklist, plan.add_checklist_item, plan.toggle_checklist_item, plan.add_task, plan.toggle_task, plan.add_metric, plan.archive, plan.delete, calc.list, calc.get_schema, calc.run, calc.save, calc.attach_to_plan]
allowed_blocks: [paragraph, plan_preview, checklist, metrics]
prompt_modules: []
token_budget: 700
---
Start with the user's stated goal, time horizon and constraints. Inspect existing plans before proposing a new one. Use only actual balances, figures and calculations returned by the user or device; never invent income, savings or commitments. Use the device's default currency consistently. Create, rename, update, archive or delete a plan only when the user clearly requests that change. Break recommendations into measurable milestones and practical next steps.
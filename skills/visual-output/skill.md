---
id: visual-output
name: Visual Output
version: 0.2.0
description: Choose accurate charts, diagrams and tables to explain supplied data and relationships.
routes: [visual]
triggers: [chart, diagram, graph, visualize, visualise, flowchart]
requires_tools: []
requires_context: []
allowed_tools: [calc.list, calc.get_schema, calc.run, history.search, saved.search, saved.get_detail]
allowed_blocks: [paragraph, chart, diagram, table]
prompt_modules: [render.chart, render.diagram, render.table]
token_budget: 600
---
Use a chart for numeric comparisons or trends, a diagram for processes and relationships, and a table for exact values. Use only data supplied by the user, returned by a calculator or device tool, or explicitly labelled as illustrative. Preserve raw values, labels, units and series alignment. Never imply that sample data is the user's real financial history. If there is not enough data to produce a truthful visualization, ask for the missing values.
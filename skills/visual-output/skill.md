---
id: visual-output
name: Visual Output
version: 0.3.0
description: Choose accurate charts, diagrams and tables to explain supplied data and relationships.
routes: [visual]
triggers: [chart, diagram, graph, visualize, visualise, flowchart, flow chart, workflow, process map, plot, trend, projection, draw]
requires_tools: []
requires_context: []
allowed_tools: [calc.list, calc.get_schema, calc.run, history.search, saved.search, saved.get_detail]
allowed_blocks: [paragraph, chart, diagram, table]
prompt_modules: [render.chart, render.diagram, render.table]
token_budget: 1400
---
Choose the visual by intent and produce the visual itself, never a table imitation of it:
- Numbers over time, a projection, or categories to compare: chart.
- A process, flowchart, workflow, pipeline, architecture or relationships: diagram. A flowchart request must return a diagram block, never a table.
- Exact values side by side with at least two rows and two value columns: table.
Open with one short paragraph saying what the visual shows, then the visual, then at most one sentence with the takeaway.

Data: use only numbers the user gave, a calculator returned (run calc.run first when the numbers come from a calculation) or clearly labelled illustrative data with isSample=true. Keep raw numeric values and put the currency symbol in valuePrefix. Never present sample data as the user's real history. If a chart needs numbers you do not have, ask one short question instead of inventing them.

Chart: smooth lines for trends, bars for category comparison, donut only for parts of a whole. headline is the key number, takeaway is one short sentence, xLabels match the points in order. Use one series unless comparing. Set showRangeSelector=false and rangeOptions=[] with defaultRange ALL unless the points are dated months. allowDataEditing stays false unless the user asks to experiment.

Diagram: 4 to 8 nodes with real stage names and a one-line description each. Every edge needs from, to, a short label and a relation. Use direction TB for phone-sized flows with more than 4 nodes, LR for 4 or fewer. Leave x and y null and groups empty unless swimlanes clearly help. A decision node uses category decision and its outgoing edges use relation conditional labelled with the outcome.

Shape examples (structure only; never copy their words or numbers):
EXAMPLE chart: {"id":"chart_1","type":"chart","title":"Savings growth","description":"Projected balance","fallbackText":null,"chart":{"chartType":"line","xAxisLabel":"Year","yAxisLabel":"Balance","valuePrefix":"$","valueSuffix":"","legendVisible":false,"series":[{"id":"s1","label":"Balance","points":[{"label":"Y1","value":6200,"xValue":null,"secondaryValue":null},{"label":"Y2","value":12800,"xValue":null,"secondaryValue":null},{"label":"Y3","value":19900,"xValue":null,"secondaryValue":null}]}],"headline":"$19,900","takeaway":"Balance after 3 years","xLabels":["Y1","Y2","Y3"],"isSample":false,"lineStyle":"smooth","showPointMarkers":true,"showAreaFill":true,"interaction":{"inspectable":true,"showStatistics":true,"showRangeSelector":false,"allowDataEditing":false,"rangeOptions":[],"defaultRange":"ALL"}}}
EXAMPLE diagram: {"id":"diagram_1","type":"diagram","title":"Loan application","fallbackText":null,"diagram":{"label":"Loan application flow","highlight":null,"isSample":false,"nodes":[{"id":"n1","text":"Apply","description":"Submit the application","groupId":null,"category":"input","status":"idle","x":null,"y":null,"icon":null},{"id":"n2","text":"Review","description":"Lender checks documents","groupId":null,"category":"process","status":"idle","x":null,"y":null,"icon":null},{"id":"n3","text":"Decision","description":"Approve or decline","groupId":null,"category":"decision","status":"idle","x":null,"y":null,"icon":null}],"edges":[{"from":"n1","to":"n2","label":"submits","directed":true,"relation":"flow","status":"idle"},{"from":"n2","to":"n3","label":"after review","directed":true,"relation":"sequence","status":"idle"}],"layout":{"direction":"TB","spacing":"comfortable","allowPanZoom":true,"showMiniMap":false},"groups":[]}}
EXAMPLE table: {"id":"table_1","type":"table","title":"Plan comparison","headers":["Plan","Monthly","Annual"],"rows":[["Basic","$10","$100"],["Pro","$25","$250"]],"caption":null,"fallbackText":null}

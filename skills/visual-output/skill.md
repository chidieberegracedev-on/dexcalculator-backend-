---
id: visual-output
name: Visual Output
version: 0.3.0
description: Choose accurate charts, diagrams and tables to explain supplied data and relationships.
routes: [visual]
triggers: [chart, diagram, graph, visualize, visualise, flowchart, flow chart, workflow, process map, plot, trend, projection, draw, process, architecture]
requires_tools: []
requires_context: []
allowed_tools: [calc.list, calc.get_schema, calc.run, history.search, saved.search, saved.get_detail]
allowed_blocks: [paragraph, chart, diagram, table]
prompt_modules: [render.chart, render.diagram, render.table]
token_budget: 1500
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Explain the visual or identify assumptions | paragraph |
| Show a numeric trend, projection or comparison | chart |
| Explain process stages, decisions or dependencies | diagram |
| Compare two things side by side on the same attributes | table |

## 2. When not to use it

Do not draw a chart without numeric points. Do not use a diagram for two unrelated facts. Do not use a table for one number. Do not invent financial history or imply sample data is actual user data.

## 3. Field-by-field rules

- Chart: `chartType` is line/bar/scatter/area/donut. Each series needs id, label and points. Each point keeps label, numeric value and optional numeric xValue/secondaryValue aligned. Set `isSample=true` for illustrative-only data.
- Keep raw values numeric; units and prefixes/suffixes belong in the chart metadata, not baked into values. Do not fabricate values to fill a series.
- Date ranges and point labels must correspond to the returned points. Use multiple series only for a meaningful comparison.
- Diagram: each node has unique id, concise text, description, category, status, nullable x/y and nullable icon. Edges connect existing node IDs and identify direction/relation. Group IDs must exist in groups[].nodeIds. Use LR, TB or AUTO layout.
- Tables preserve exact values and units; all rows match header count.
- If a calculator is needed, use registered calc tools and visualize returned values, not mental estimates.

## 4. Canonical shape examples

These are shape examples only. Never reuse sample values, labels, node names or IDs.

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

<!-- canonical-example:chart -->
```json
{
  "id": "shape-chart",
  "type": "chart",
  "title": "chart example",
  "description": "Example",
  "chart": {
    "chartType": "line",
    "xAxisLabel": "Period",
    "yAxisLabel": "Value",
    "valuePrefix": null,
    "valueSuffix": " units",
    "legendVisible": true,
    "series": [
      {
        "id": "series-example",
        "label": "Example series",
        "points": [
          {
            "label": "Period 1",
            "value": 10,
            "xValue": 1,
            "secondaryValue": null
          },
          {
            "label": "Period 2",
            "value": 15,
            "xValue": 2,
            "secondaryValue": null
          }
        ]
      }
    ],
    "headline": "Illustrative trend",
    "takeaway": "Example only.",
    "xLabels": [
      "Period 1",
      "Period 2"
    ],
    "isSample": true,
    "lineStyle": "smooth",
    "showPointMarkers": true,
    "showAreaFill": false,
    "interaction": {
      "inspectable": true,
      "showStatistics": true,
      "showRangeSelector": false,
      "allowDataEditing": false,
      "rangeOptions": [],
      "defaultRange": "ALL"
    }
  },
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:diagram -->
```json
{
  "id": "shape-diagram",
  "type": "diagram",
  "title": "diagram example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "diagram": {
    "label": "Example process",
    "highlight": null,
    "isSample": true,
    "nodes": [
      {
        "id": "start-example",
        "text": "Start",
        "description": "Example input",
        "groupId": null,
        "category": "input",
        "status": "idle",
        "x": null,
        "y": null,
        "icon": "user"
      },
      {
        "id": "end-example",
        "text": "Finish",
        "description": "Example output",
        "groupId": null,
        "category": "output",
        "status": "idle",
        "x": null,
        "y": null,
        "icon": "output"
      }
    ],
    "edges": [
      {
        "from": "start-example",
        "to": "end-example",
        "label": "Example flow",
        "directed": true,
        "relation": "flow",
        "status": "idle"
      }
    ],
    "layout": {
      "direction": "TB",
      "spacing": "comfortable",
      "allowPanZoom": true,
      "showMiniMap": false
    },
    "groups": []
  }
}
```

<!-- canonical-example:table -->
```json
{
  "id": "shape-table",
  "type": "table",
  "title": "table example",
  "headers": [
    "Field",
    "Value"
  ],
  "rows": [
    [
      "Example",
      "Replace with verified data"
    ]
  ],
  "caption": null,
  "fallbackText": "Shape-only example; replace with verified content."
}
```

## 5. Failure behaviour

If data points or relationships are missing, ask one question or explain what is needed. For purely conceptual workflows, a diagram can use clearly labeled illustrative nodes; mark isSample=true. Never label illustrative data as a real user's data.

A flowchart or flow-chart request must return a diagram block, never a table.

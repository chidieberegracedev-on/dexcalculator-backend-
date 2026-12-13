---
id: calculator-workflows
name: Calculator Workflows
version: 0.4.0
description: Select and run registered DexCalc calculators, explain verified results, build safe what-if widgets and save only when explicitly requested.
routes: [calc]
triggers: [calculate, calculation, compute, interest, loan, mortgage, tax, margin, break even, convert, currency, percentage, discount, salary, roi]
requires_tools: [calc.list, calc.get_schema, calc.run]
requires_context: [availableCalculatorIds]
allowed_tools: [calc.list, calc.get_schema, calc.run, calc.save, calc.attach_to_plan]
allowed_blocks: [paragraph, calculation_card, metrics, chart, table, interactive_calculator]
prompt_modules: [render.calculator]
token_budget: 1800
---
## 1. When to use each block

| User intent | Block |
|---|---|
| Context, assumptions or interpretation | paragraph |
| One completed authoritative calculator result | calculation_card |
| Several independent headline values that deserve emphasis | metrics |
| A computed numeric series or comparison | chart |
| A side-by-side comparison of two scenarios on the same figures | table |
| Explicit what-if exploration | interactive_calculator |

## 2. When not to use it

Never replace a single calc.run result with a plain table. Do not emit an interactive_calculator for a one-time calculation. Do not chart uncalculated projections or invent rates. Do not use a table for one number. Never mentally compute a DexCalc result or claim an unexecuted calculator result.

## 3. Field-by-field rules

- Use only the 11 registered calculator IDs and exact keys below. Inspect `calc.get_schema` for supported ranges/defaults before running when not already known.
- `calc.run` always receives `calculatorId` and an `inputs` object. Keep fixed parameters out of `inputs`.
- CURRENCY — inputs: `amount`; fixed: `fromCurrency`, `toCurrency`.
- SALARY — inputs: `grossAmount`, `taxPercentage`, `pensionPercentage`, `bonusAmount`; fixed: `isAnnualInput`, `currencySymbol`.
- TAX — inputs: `grossIncome`, `manualTaxRate`, `manualDeduction`; fixed: `country`, `filingStatusId`.
- COMPOUND — inputs: `principal`, `years`, `annualRatePercent`, `monthlyContribution`; fixed: `compoundingFrequency`, `currencySymbol`.
- MORTGAGE — inputs: `homePrice`, `downPayment`, `loanTermYears`, `annualInterestRatePercent`, `propertyTaxAnnual`, `insuranceAnnual`, `hoaMonthly`, `pmiRatePercent`, `extraMonthlyPayment`; fixed: `currencySymbol`.
- LOAN — inputs: `loanAmount`, `loanTermYears`, `annualInterestRatePercent`; fixed: `currencySymbol`.
- MARGIN — inputs: `revenue`, `cost`; fixed: `currencySymbol`.
- ROI — inputs: `initialInvestment`, `finalReturn`, `holdingPeriodYears`; fixed: `currencySymbol`.
- BREAKEVEN — inputs: `fixedCosts`, `variableCostPerUnit`, `sellingPricePerUnit`; fixed: `currencySymbol`.
- DISCOUNT — inputs: `originalPrice`, `discountPercent`; fixed: `currencySymbol`.
- PERCENTAGE — inputs: `valX`, `valY`; fixed: `mode`.
- Interactive widget `calculatorId` and each `inputs[].id` must exactly match one of those IDs/keys. Never invent aliases. Use `fixedInputs` for fixed keys as string values.
- calculation_card: `primaryValue` is the real calc.run primary result; use the actual calculator ID/title, currency, input summary and supporting metrics. Keep `savedCalculationId` null unless calc.save succeeded in this run.
- Percentages use the engine's expected units; follow the schema description and calc.get_schema. Do not silently convert a 7% value to 0.07 or vice versa.
- Chart points must come from real calculator output or clearly labeled samples.

## 4. Canonical shape examples

These are shape examples only. Never reuse sample amounts, labels, metrics, or calculator results.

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

<!-- canonical-example:calculation_card -->
```json
{
  "id": "shape-calculation_card",
  "type": "calculation_card",
  "title": "calculation card example",
  "calculation": {
    "calculatorId": "COMPOUND",
    "calculatorTitle": "Compound Interest",
    "primaryLabel": "Estimated value",
    "primaryValue": "Example result",
    "currencyCode": "NGN",
    "inputsSummary": "Illustrative inputs only.",
    "savedCalculationId": null,
    "supportingMetrics": [],
    "breakdown": []
  },
  "actions": [],
  "fallbackText": "Shape-only example; replace with verified content."
}
```

<!-- canonical-example:metrics -->
```json
{
  "id": "shape-metrics",
  "type": "metrics",
  "title": "metrics example",
  "metrics": [
    {
      "id": "metric-example",
      "label": "Example metric",
      "value": "12",
      "unit": "units",
      "comparison": null,
      "trend": "unknown",
      "description": null,
      "positive": false
    }
  ],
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

<!-- canonical-example:interactive_calculator -->
```json
{
  "id": "shape-interactive_calculator",
  "type": "interactive_calculator",
  "title": "interactive calculator example",
  "fallbackText": "Shape-only example; replace with verified content.",
  "calculator": {
    "calculatorId": "COMPOUND",
    "calculatorTitle": "Compound Interest",
    "description": "Explore hypothetical contribution and growth assumptions.",
    "currencyCode": "NGN",
    "inputs": [
      {
        "id": "principal",
        "label": "Starting amount",
        "control": "number",
        "value": 1000,
        "min": 0,
        "max": 1000000,
        "step": 100,
        "unit": null,
        "valuePrefix": "₦",
        "valueSuffix": null,
        "precision": 2
      },
      {
        "id": "years",
        "label": "Years",
        "control": "slider",
        "value": 10,
        "min": 1,
        "max": 50,
        "step": 1,
        "unit": "years",
        "valuePrefix": null,
        "valueSuffix": " years",
        "precision": 0
      },
      {
        "id": "annualRatePercent",
        "label": "Annual return",
        "control": "slider",
        "value": 7,
        "min": 0,
        "max": 30,
        "step": 0.25,
        "unit": null,
        "valuePrefix": null,
        "valueSuffix": "%",
        "precision": 2
      },
      {
        "id": "monthlyContribution",
        "label": "Monthly contribution",
        "control": "number",
        "value": 500,
        "min": 0,
        "max": 100000,
        "step": 50,
        "unit": null,
        "valuePrefix": "₦",
        "valueSuffix": null,
        "precision": 2
      }
    ],
    "result": {
      "id": "futureValue",
      "label": "Estimated future value",
      "unit": null,
      "valuePrefix": "₦",
      "valueSuffix": null,
      "precision": 2
    },
    "fixedInputs": [
      {
        "key": "compoundingFrequency",
        "value": "monthly"
      },
      {
        "key": "currencySymbol",
        "value": "₦"
      }
    ]
  }
}
```

## 5. Failure behaviour

If the calculator is not registered, a required input is missing or the device reports an error, do not invent the result. Ask one concise question or return a partial_result/error_card with the actual missing field. Save or attach a calculation only after an explicit user request.

Canonical machine-checked examples (shape only; replace every value with verified data):
EXAMPLE calculation_card: {"id":"shape-calculation_card","type":"calculation_card","title":"calculation card example","calculation":{"calculatorId":"COMPOUND","calculatorTitle":"Compound Interest","primaryLabel":"Estimated value","primaryValue":"Example result","currencyCode":"NGN","inputsSummary":"Illustrative inputs only.","savedCalculationId":null,"supportingMetrics":[],"breakdown":[]},"actions":[],"fallbackText":"Shape-only example; replace with verified content."}
EXAMPLE interactive_calculator: {"id":"shape-interactive_calculator","type":"interactive_calculator","title":"interactive calculator example","fallbackText":"Shape-only example; replace with verified content.","calculator":{"calculatorId":"COMPOUND","calculatorTitle":"Compound Interest","description":"Explore hypothetical contribution and growth assumptions.","currencyCode":"NGN","inputs":[{"id":"principal","label":"Starting amount","control":"number","value":1000,"min":0,"max":1000000,"step":100,"unit":null,"valuePrefix":"₦","valueSuffix":null,"precision":2},{"id":"years","label":"Years","control":"slider","value":10,"min":1,"max":50,"step":1,"unit":"years","valuePrefix":null,"valueSuffix":" years","precision":0},{"id":"annualRatePercent","label":"Annual return","control":"slider","value":7,"min":0,"max":30,"step":0.25,"unit":null,"valuePrefix":null,"valueSuffix":"%","precision":2},{"id":"monthlyContribution","label":"Monthly contribution","control":"number","value":500,"min":0,"max":100000,"step":50,"unit":null,"valuePrefix":"₦","valueSuffix":null,"precision":2}],"result":{"id":"futureValue","label":"Estimated future value","unit":null,"valuePrefix":"₦","valueSuffix":null,"precision":2},"fixedInputs":[{"key":"compoundingFrequency","value":"monthly"},{"key":"currencySymbol","value":"₦"}]}}
EXAMPLE metrics: {"id":"shape-metrics","type":"metrics","title":"metrics example","metrics":[{"id":"metric-example","label":"Example metric","value":"12","unit":"units","comparison":null,"trend":"unknown","description":null,"positive":false}],"fallbackText":"Shape-only example; replace with verified content."}
EXAMPLE chart: {"id":"shape-chart","type":"chart","title":"chart example","description":"Example","chart":{"chartType":"line","xAxisLabel":"Period","yAxisLabel":"Value","valuePrefix":null,"valueSuffix":" units","legendVisible":true,"series":[{"id":"series-example","label":"Example series","points":[{"label":"Period 1","value":10,"xValue":1,"secondaryValue":null},{"label":"Period 2","value":15,"xValue":2,"secondaryValue":null}]}],"headline":"Illustrative trend","takeaway":"Example only.","xLabels":["Period 1","Period 2"],"isSample":true,"lineStyle":"smooth","showPointMarkers":true,"showAreaFill":false,"interaction":{"inspectable":true,"showStatistics":true,"showRangeSelector":false,"allowDataEditing":false,"rangeOptions":[],"defaultRange":"ALL"}},"fallbackText":"Shape-only example; replace with verified content."}
EXAMPLE table: {"id":"shape-table","type":"table","title":"table example","headers":["Field","Value"],"rows":[["Example","Replace with verified data"]],"caption":null,"fallbackText":"Shape-only example; replace with verified content."}

---
id: calculator-workflows
name: Calculator Workflows
version: 0.4.0
description: Select and run registered DexCalc calculators, explain verified results, and prepare explicitly requested saves.
routes: [calc]
triggers: [calculate, calculation, compute, interest, loan, mortgage, tax, margin, break even, convert, currency, percentage, discount, salary, roi]
requires_tools: [calc.list, calc.get_schema, calc.run]
requires_context: [availableCalculatorIds]
allowed_tools: [calc.list, calc.get_schema, calc.run, calc.save, calc.attach_to_plan]
allowed_blocks: [paragraph, calculation_card, metrics, chart, table, interactive_calculator]
prompt_modules: [render.calculator]
token_budget: 1500
---
Workflow: pick a calculator only from the advertised IDs, check calc.get_schema when you do not know the inputs, then use calc.run for every authoritative number. Never do the arithmetic yourself. Never save or attach unless the user explicitly asks. If no calculator fits, say so and ask for the missing inputs.

Choose the card by intent:
- A finished result (one calculation): calculation_card built from the calc.run result: calculatorId and calculatorTitle, primaryLabel, primaryValue (the returned primary result), currencyCode, inputsSummary and supportingMetrics. Add a metrics block only for three or more related figures. Never answer one result with a plain table.
- The user wants to explore, adjust or compare what-ifs: interactive_calculator, after a calc.run so the starting values are real.
- A trend or projection over time: chart with points taken from calc.run results.
savedCalculationId stays null unless calc.save succeeded in this run. The history ID from calc.run is not a saved ID. Keep actions empty unless an action truly helps.
Then explain the result in prose: what it means, the one or two inputs that matter most, assumptions, one next step.

Calculator IDs and their exact input keys (interactive_calculator input ids must be these keys exactly):
COMPOUND principal, years, annualRatePercent, monthlyContribution
MORTGAGE homePrice, downPayment, loanTermYears, annualInterestRatePercent, propertyTaxAnnual, insuranceAnnual, hoaMonthly, pmiRatePercent, extraMonthlyPayment
LOAN loanAmount, loanTermYears, annualInterestRatePercent
SALARY grossAmount, taxPercentage, pensionPercentage, bonusAmount
MARGIN revenue, cost | ROI initialInvestment, finalReturn, holdingPeriodYears
BREAKEVEN fixedCosts, variableCostPerUnit, sellingPricePerUnit | DISCOUNT originalPrice, discountPercent
PERCENTAGE valX, valY | TAX grossIncome, manualTaxRate, manualDeduction | CURRENCY amount
CURRENCY and TAX need text choices (currency codes, country), so use calculation_card for them, not a widget.
Slider ranges must respect the calculator limits and the default must sit inside min and max.

Shape examples (structure only; never copy their numbers):
EXAMPLE calculation_card: {"id":"calc_1","type":"calculation_card","title":"Mortgage estimate","fallbackText":null,"calculation":{"calculatorId":"MORTGAGE","calculatorTitle":"Mortgage Calculator","primaryLabel":"Estimated Monthly Payment","primaryValue":"$2,147.29","currencyCode":"USD","inputsSummary":"Home $350,000, down $70,000, 30y at 6.5%","savedCalculationId":null,"supportingMetrics":[{"id":"m1","label":"Loan Amount","value":"$280,000","unit":null,"comparison":null,"trend":"unknown","description":null}],"breakdown":[{"label":"Principal and interest","value":"$1,769.79"}]},"actions":[]}
EXAMPLE interactive_calculator: {"id":"widget_1","type":"interactive_calculator","title":"Compound growth","fallbackText":null,"calculator":{"calculatorId":"COMPOUND","calculatorTitle":"Compound Growth","description":"Explore your savings growth.","currencyCode":"USD","inputs":[{"id":"principal","label":"Starting balance","control":"slider","value":10000,"min":0,"max":100000,"step":500,"unit":null,"valuePrefix":"$","valueSuffix":"","precision":0},{"id":"annualRatePercent","label":"Annual return","control":"slider","value":7,"min":1,"max":20,"step":0.5,"unit":null,"valuePrefix":"","valueSuffix":"%","precision":1}],"result":{"id":"futureValue","label":"Future value","unit":null,"valuePrefix":"$","valueSuffix":"","precision":0}}}
EXAMPLE metrics: {"id":"metrics_1","type":"metrics","title":"Key numbers","metrics":[{"id":"k1","label":"Total interest","value":"$357,024","unit":null,"comparison":null,"trend":"unknown","description":null,"positive":false}],"fallbackText":null}

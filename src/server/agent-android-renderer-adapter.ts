/**
 * Canonical-to-wire adapter for dexcalc.android.renderer.v1.
 *
 * The model is validated against the strict canonical schema first. Artifact
 * materialization then updates the canonical flat blocks. This adapter runs
 * last and is the only place that constructs Android nested DTOs and wire names.
 */
import { domainOf, faviconFor } from "./agent-web-tools.js";
import { sanitizeHtmlCard, sanitizeSvg } from "./agent-markup-sanitizer.js";

export const ANDROID_RENDERER_CONTRACT_VERSION = "dexcalc.android.renderer.v1";

export interface AndroidRendererAdapterContext {
  toolResults?: unknown[];
}

const ACTION_KINDS = new Set([
  "open_plan", "open_schedule", "open_calculator",
  "open_saved_calculation", "copy_text", "continue_prompt",
]);

const BLOCK_ALIASES: Record<string, string> = {
  h: "heading", text: "paragraph", markdown: "paragraph", p: "paragraph",
  cite: "citation", svg: "svg_illustration", illustration: "svg_illustration", ui_card: "html_card", flow: "diagram", canvas: "diagram", architecture_diagram: "diagram",
  opts: "options", check: "checklist", imgs: "images", score: "sports", elect: "election",
  conn: "connector", interactivecalculatorblock: "interactive_calculator", calc: "interactive_calculator",
  calculator_widget: "interactive_calculator", interactive_calc: "interactive_calculator",
  website_block: "website", websiteblock: "website", web_artifact: "website", html_preview: "website",
  download_block: "download", downloadblock: "download", file_download: "download", artifact_download: "download",
  bundle_block: "bundle", bundleblock: "bundle", multi_file_bundle: "bundle", project_bundle: "bundle",
  calculation: "calculation_card", plan_card: "plan_preview", schedule_card: "schedule_preview",
  copy: "copy_card", warning: "partial_result", error: "error_card",
};

const CALCULATOR_INPUT_KEYS: Record<string, { inputs: string[]; fixed: string[]; widget: boolean }> = {
  COMPOUND: { inputs: ["principal", "years", "annualRatePercent", "monthlyContribution"], fixed: ["compoundingFrequency", "currencySymbol"], widget: true },
  MORTGAGE: { inputs: ["homePrice", "downPayment", "loanTermYears", "annualInterestRatePercent", "propertyTaxAnnual", "insuranceAnnual", "hoaMonthly", "pmiRatePercent", "extraMonthlyPayment"], fixed: ["currencySymbol"], widget: true },
  LOAN: { inputs: ["loanAmount", "loanTermYears", "annualInterestRatePercent"], fixed: ["currencySymbol"], widget: true },
  SALARY: { inputs: ["grossAmount", "taxPercentage", "pensionPercentage", "bonusAmount"], fixed: ["isAnnualInput", "currencySymbol"], widget: true },
  MARGIN: { inputs: ["revenue", "cost"], fixed: ["currencySymbol"], widget: true },
  ROI: { inputs: ["initialInvestment", "finalReturn", "holdingPeriodYears"], fixed: ["currencySymbol"], widget: true },
  BREAKEVEN: { inputs: ["fixedCosts", "variableCostPerUnit", "sellingPricePerUnit"], fixed: ["currencySymbol"], widget: true },
  DISCOUNT: { inputs: ["originalPrice", "discountPercent"], fixed: ["currencySymbol"], widget: true },
  PERCENTAGE: { inputs: ["valX", "valY"], fixed: ["mode"], widget: true },
  TAX: { inputs: ["grossIncome", "manualTaxRate", "manualDeduction"], fixed: ["country", "filingStatusId"], widget: true },
  CURRENCY: { inputs: ["amount"], fixed: ["fromCurrency", "toCurrency"], widget: false },
};



function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function copyIfMissing(target: Record<string, any>, key: string, value: unknown): void {
  if (target[key] === undefined && value !== undefined) target[key] = value;
}

function recordsDeep(value: unknown, depth = 0): Record<string, any>[] {
  if (depth > 5 || value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.flatMap((item) => recordsDeep(item, depth + 1));
  if (!isRecord(value)) return [];
  return [value, ...Object.values(value).flatMap((item) => recordsDeep(item, depth + 1))];
}

function toolResultRecords(context: AndroidRendererAdapterContext, toolId: string): Record<string, any>[] {
  return (context.toolResults ?? []).filter(isRecord)
    .filter((item) => item.toolId === toolId || item.name === toolId || item.tool_id === toolId)
    .flatMap((item) => recordsDeep(item.output ?? item.result ?? item.data ?? item));
}

function findToolOutput(context: AndroidRendererAdapterContext, toolId: string, calculatorId?: string): Record<string, any> | null {
  const records = toolResultRecords(context, toolId).reverse();
  const wanted = calculatorId?.toUpperCase();
  return records.find((item) => !wanted || String(item.calculatorId ?? "").toUpperCase() === wanted) ?? records[0] ?? null;
}

function findValue(records: Record<string, any>[], keys: string[]): unknown {
  for (const record of records) {
    for (const key of keys) if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
}

function toNumericMillis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 1e12) return Math.trunc(value);
    if (value > 1e9) return Math.trunc(value * 1000);
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return toNumericMillis(numeric);
  }
  return null;
}

function getScheduleStartAtMillis(context: AndroidRendererAdapterContext, scheduleId: string): number | null {
  const results = (context.toolResults ?? []).filter(isRecord)
    .filter((item) => typeof item.toolId === "string" && item.toolId.startsWith("calendar.") && item.ok === true);
  const records = results.flatMap((item) => recordsDeep(item.output ?? item.result ?? item.data ?? item));
  const match = records.find((item) =>
    String(item.scheduleId ?? item.id ?? item.itemId ?? "") === scheduleId
    && (item.startAtMillis !== undefined || item.startAt !== undefined || item.startTimeMillis !== undefined || item.startAtIso !== undefined),
  );
  if (!match) return null;
  return toNumericMillis(match.startAtMillis ?? match.startTimeMillis ?? match.startAt ?? match.startAtIso);
}

function normalizeActions(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 3).filter(isRecord).map((action) => {
    const actionType = typeof action.kind === "string" ? action.kind
      : typeof action.actionType === "string" ? action.actionType
      : typeof action.type === "string" ? action.type : "";
    const result: Record<string, any> = {
      id: typeof action.id === "string" ? action.id : "",
      label: typeof action.label === "string" ? action.label : "",
      actionType: ACTION_KINDS.has(actionType) ? actionType : "continue_prompt",
      prompt: typeof action.prompt === "string" ? action.prompt : null,
      isPrimary: action.isPrimary === true,
      copyText: actionType === "copy_text" && typeof action.copyText === "string" ? action.copyText : null,
    };
    if (actionType === "open_calculator") {
      const target = typeof action.targetId === "string" ? action.targetId : action.calculatorId;
      result.calculatorId = typeof target === "string" ? target.toUpperCase() : null;
    } else {
      result.targetId = typeof action.targetId === "string" ? action.targetId : null;
    }
    return result;
  });
}

function currencySymbol(code: unknown): string | null {
  const values: Record<string, string> = {
    NGN: "₦", USD: "$", GBP: "£", EUR: "€", INR: "₹",
    ZAR: "R", CAD: "C$", AUD: "A$", JPY: "¥", KES: "KSh", GHS: "GH₵",
  };
  return typeof code === "string" ? values[code.toUpperCase()] ?? null : null;
}

function inputValuesFromCalcRun(context: AndroidRendererAdapterContext, calculatorId: string): Record<string, unknown> {
  const run = findToolOutput(context, "calc.run", calculatorId);
  if (!run) return {};
  const records = recordsDeep(run.inputState ?? run.inputs ?? run.input ?? {});
  const result: Record<string, unknown> = {};
  for (const record of records) for (const [key, value] of Object.entries(record)) {
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") result[key] = value;
  }
  return result;
}

function schemaInputsFromCalcTool(context: AndroidRendererAdapterContext, calculatorId: string): Record<string, Record<string, any>> {
  const schema = findToolOutput(context, "calc.get_schema", calculatorId);
  const map: Record<string, Record<string, any>> = {};
  if (schema && Array.isArray(schema.inputs)) {
    for (const item of schema.inputs) if (isRecord(item) && typeof item.key === "string") map[item.key] = item;
  }
  return map;
}

function normalizeInteractiveCalculator(block: Record<string, any>, context: AndroidRendererAdapterContext): Record<string, any> | null {
  const calculator = isRecord(block.calculator) ? block.calculator
    : isRecord(block.interactiveCalculator) ? block.interactiveCalculator : null;
  if (!calculator) return null;
  const calculatorId = typeof calculator.calculatorId === "string" ? calculator.calculatorId.toUpperCase() : "";
  const keyContract = CALCULATOR_INPUT_KEYS[calculatorId];
  if (!keyContract || !keyContract.widget) return null;
  const rawInputs = Array.isArray(calculator.inputs) ? calculator.inputs : [];
  const validInputs = rawInputs.filter((input) => isRecord(input)
    && typeof (input.id ?? input.key) === "string"
    && keyContract.inputs.includes(String(input.id ?? input.key)));
  if (!validInputs.length) return null;

  const schemaInputs = schemaInputsFromCalcTool(context, calculatorId);
  const runInputValues = inputValuesFromCalcRun(context, calculatorId);
  const currencyCode = typeof calculator.currencyCode === "string" ? calculator.currencyCode.toUpperCase() : null;
  const symbol = currencySymbol(currencyCode);
  const inputs = validInputs.map((input) => {
    const key = String(input.id ?? input.key);
    const schema = schemaInputs[key] ?? {};
    const suffix = input.valueSuffix ?? input.suffix ?? schema.suffix ?? null;
    const prefix = input.valuePrefix ?? input.prefix ?? schema.prefix ?? null;
    let type = input.control ?? input.type ?? schema.type ?? "number";
    if (suffix === "%") type = "percent";
    else if (symbol && (prefix === symbol || input.valuePrefix === symbol)) type = "currency";
    else if (Number(input.precision ?? 2) === 0) type = "integer";
    const defaultValue = schema.defaultValue ?? input.value ?? input.defaultValue ?? null;
    const initialValue = runInputValues[key] ?? defaultValue;
    return {
      key,
      label: input.label ?? schema.label ?? key,
      type,
      defaultValue,
      initialValue,
      min: schema.min ?? input.min ?? null,
      max: schema.max ?? input.max ?? null,
      step: schema.step ?? input.step ?? null,
      unit: input.unit ?? null,
      prefix,
      suffix,
      precision: Number.isInteger(input.precision) ? input.precision : 2,
    };
  });
  const fixedAllowed = new Set(keyContract.fixed);
  const fixedInputs = Array.isArray(calculator.fixedInputs)
    ? calculator.fixedInputs.filter((item: unknown) => isRecord(item)
      && typeof item.key === "string" && fixedAllowed.has(item.key) && typeof item.value === "string")
    : [];
  if (currencyCode && symbol && fixedAllowed.has("currencySymbol") && !fixedInputs.some((item: any) => item.key === "currencySymbol")) {
    fixedInputs.push({ key: "currencySymbol", value: symbol });
  }
  if (calculatorId === "TAX" && !fixedInputs.some((item: any) => item.key === "country" && item.value.trim().length > 0)) return null;
  const run = findToolOutput(context, "calc.run", calculatorId);
  const runRecords = run ? recordsDeep(run.supportingMetrics ?? []) : [];
  const supportingMetrics = runRecords.filter((item) => typeof item.label === "string")
    .map((item, index) => ({
      id: typeof item.id === "string" ? item.id : `supporting_metric_${index + 1}`,
      label: item.label,
      value: String(item.value ?? item.formattedValue ?? ""),
      unit: item.unit ?? null,
      comparison: item.comparison ?? null,
      trend: ["up", "down", "flat"].includes(item.trend) ? item.trend : "unknown",
      description: item.description ?? null,
    }));
  return {
    calculatorId,
    title: calculator.calculatorTitle ?? calculator.title ?? block.title ?? null,
    description: calculator.description ?? null,
    currency: symbol,
    currencyCode,
    currencySymbol: symbol,
    inputs,
    fixedInputs,
    primaryLabel: calculator.result?.label ?? calculator.primaryLabel ?? "Result",
    supportingMetrics,
  };
}

function parsePointDate(label: unknown, xValue: unknown): number | null {
  if (typeof label === "string") {
    const parsed = Date.parse(label);
    if (Number.isFinite(parsed) && /\d{4}/.test(label)) return parsed;
  }
  return toNumericMillis(xValue);
}

function normalizeChart(chartValue: unknown): Record<string, any> {
  const chart = isRecord(chartValue) ? { ...chartValue } : {};
  const interaction = isRecord(chart.interaction) ? { ...chart.interaction } : {};
  const series: Array<Record<string, any>> = Array.isArray(chart.series) ? chart.series.filter(isRecord).map((item) => {
    const next: Record<string, any> = { ...item, name: item.label };
    delete next.color;
    return next;
  }) : [];
  const allDates = series.flatMap((item) => Array.isArray(item.points)
    ? item.points.map((point: unknown) => isRecord(point) ? parsePointDate(point.label, point.xValue) : null).filter((v: number | null): v is number => v !== null)
    : []);
  const labelDates = Array.isArray(chart.xLabels)
    ? chart.xLabels.map((value: unknown) => parsePointDate(value, null)).filter((v: number | null): v is number => v !== null)
    : [];
  const dates = [...allDates, ...labelDates];
  const uniqueDates = [...new Set(dates)].sort((a, b) => a - b);
  const dateBased = uniqueDates.length > 0;
  const latest = uniqueDates[uniqueDates.length - 1] ?? 0;
  const rangeMeta: Record<string, { label: string; days: number | null }> = {
    "1M": { label: "1M", days: 31 },
    "3M": { label: "3M", days: 92 },
    "6M": { label: "6M", days: 183 },
    "12M": { label: "1Y", days: 366 },
    "ALL": { label: "ALL", days: null },
  };
  const rangeOptions = Array.isArray(interaction.rangeOptions) ? interaction.rangeOptions : [];
  const dateRanges = dateBased ? rangeOptions.filter((key: unknown) => typeof key === "string" && rangeMeta[key])
    .map((key: string) => {
      const meta = rangeMeta[key];
      const id = key.toLowerCase();
      const minDate = meta.days === null ? -Infinity : latest - meta.days * 86400000;
      const pointCount = uniqueDates.filter((date) => date >= minDate).length;
      return { id, key: id, label: meta.label, pointCount };
    }) : [];
  const defaultRange = typeof interaction.defaultRange === "string" ? interaction.defaultRange.toLowerCase() : "all";
  delete interaction.rangeOptions;
  const showPoints = chart.showPointMarkers === true;
  const allowDataEditing = interaction.allowDataEditing === true;
  const valuePrefix = typeof chart.valuePrefix === "string" ? chart.valuePrefix : null;
  const valueSuffix = typeof chart.valueSuffix === "string" ? chart.valueSuffix : null;
  const currencyCode = valuePrefix === "₦" ? "NGN" : valuePrefix === "$" ? "USD"
    : valuePrefix === "£" ? "GBP" : valuePrefix === "€" ? "EUR"
    : valuePrefix === "₹" ? "INR" : null;
  const result: Record<string, any> = {
    ...chart,
    series,
    lineStyle: chart.lineStyle === "step" ? "stepped" : chart.lineStyle,
    showPoints,
    allowDataEditing,
    xUnit: chart.xUnit ?? chart.xAxisLabel ?? null,
    yUnit: chart.yUnit ?? chart.yAxisLabel ?? null,
    currencyCode,
    dateRanges,
    defaultDateRange: dateBased ? defaultRange : null,
    interaction: {
      ...interaction,
      showPoints,
      allowDataEditing,
      showStatistics: interaction.showStatistics !== false,
      showRangeSelector: dateBased ? interaction.showRangeSelector !== false : false,
      defaultRange: dateBased ? defaultRange : null,
    },
  };
  delete result.showPointMarkers;
  return result;
}

function normalizeDiagram(diagramValue: unknown, blockTitle: unknown): Record<string, any> {
  const diagram = isRecord(diagramValue) ? diagramValue : {};
  const rawNodes = Array.isArray(diagram.nodes) ? diagram.nodes.filter(isRecord) : [];
  const edges = Array.isArray(diagram.edges) ? diagram.edges.filter(isRecord) : [];
  const ids = rawNodes.map((node) => String(node.id));
  const depth = new Map<string, number>();
  const incoming = new Map(ids.map((id) => [id, 0]));
  const outgoing = new Map(ids.map((id) => [id, [] as string[]]));
  for (const edge of edges) {
    const from = String(edge.from), to = String(edge.to);
    if (!incoming.has(from) || !incoming.has(to)) continue;
    incoming.set(to, (incoming.get(to) ?? 0) + 1);
    outgoing.get(from)?.push(to);
  }
  const queue = ids.filter((id) => (incoming.get(id) ?? 0) === 0);
  queue.forEach((id) => depth.set(id, 0));
  while (queue.length) {
    const id = queue.shift()!;
    for (const next of outgoing.get(id) ?? []) {
      depth.set(next, Math.max(depth.get(next) ?? 0, (depth.get(id) ?? 0) + 1));
      incoming.set(next, (incoming.get(next) ?? 1) - 1);
      if (incoming.get(next) === 0) queue.push(next);
    }
  }
  let unresolved = ids.filter((id) => !depth.has(id));
  unresolved.forEach((id, index) => depth.set(id, index));
  const direction = isRecord(diagram.layout) ? diagram.layout.direction : "AUTO";
  const horizontal = direction === "LR";
  const layout = horizontal ? "horizontal" : "vertical";
  const grouped = new Map<number, string[]>();
  ids.forEach((id, index) => {
    const level = depth.get(id) ?? index;
    if (!grouped.has(level)) grouped.set(level, []);
    grouped.get(level)!.push(id);
  });
  const position = new Map<string, { column: number; row: number }>();
  [...grouped.entries()].sort((a,b)=>a[0]-b[0]).forEach(([level, members]) => {
    members.forEach((id, index) => position.set(id, horizontal
      ? { column: level, row: index }
      : { column: index, row: level }));
  });
  const nodes = rawNodes.map((node) => ({
    id: node.id,
    text: node.text,
    label: node.text,
    description: node.description ?? null,
    group: node.groupId ?? null,
    ...(position.get(String(node.id)) ?? { column: 0, row: 0 }),
  }));
  const normalizedEdges = edges.map((edge) => ({
    id: `e_${String(edge.from)}_${String(edge.to)}`,
    from: edge.from,
    to: edge.to,
    label: edge.label ?? null,
    directed: edge.directed === true,
    type: ["flow", "dependency", "conditional", "feedback", "association", "sequence"].includes(edge.relation)
      ? edge.relation : "flow",
  }));
  const groups = (Array.isArray(diagram.groups) ? diagram.groups.filter(isRecord) : []).map((group, index) => ({
    id: group.id,
    label: group.label,
    title: group.label,
    order: index,
  }));
  return {
    title: typeof blockTitle === "string" ? blockTitle : null,
    label: diagram.label ?? (typeof blockTitle === "string" ? blockTitle : "Diagram"),
    highlight: diagram.highlight ?? null,
    isSample: diagram.isSample === true,
    nodes,
    edges: normalizedEdges,
    layout,
    groups,
    expandable: nodes.length > 6,
  };
}

function sourceDomain(source: Record<string, unknown>): string {
  if (typeof source.domain === "string" && source.domain.trim()) return source.domain.trim().replace(/^www\./i, "");
  return typeof source.url === "string" ? domainOf(source.url) : "";
}

function normalizeCitation(citationValue: unknown): Record<string, any> {
  const citation = isRecord(citationValue) ? { ...citationValue } : {};
  if (Array.isArray(citation.sources)) {
    citation.sources = citation.sources.map((source, index) => {
      if (!isRecord(source)) return source;
      return {
        ...source,
        id: typeof source.id === "string" ? source.id : `source_${index + 1}`,
        title: typeof source.title === "string" ? source.title
          : typeof source.label === "string" ? source.label : "Source",
        url: typeof source.url === "string" ? source.url : null,
        publisher: typeof source.publisher === "string" ? source.publisher
          : typeof source.domain === "string" ? source.domain : null,
        domain: sourceDomain(source),
        faviconUrl: faviconFor(sourceDomain(source)),
      };
    });
  }
  return citation;
}

function normalizeOptions(optionsValue: unknown): Record<string, any> {
  const options = isRecord(optionsValue) ? { ...optionsValue } : {};
  const choices = Array.isArray(options.choices) ? options.choices
    : Array.isArray(options.items) ? options.items : [];
  options.choices = choices.map((choice: unknown, index: number) => {
    if (typeof choice === "string") return { id: `option_${index + 1}`, text: choice, detail: null, selected: false, prompt: null };
    if (!isRecord(choice)) return choice;
    return {
      id: typeof choice.id === "string" ? choice.id : `option_${index + 1}`,
      text: typeof choice.text === "string" ? choice.text : typeof choice.label === "string" ? choice.label : "",
      detail: typeof choice.detail === "string" ? choice.detail : typeof choice.description === "string" ? choice.description : null,
      selected: choice.selected === true,
      prompt: typeof choice.prompt === "string" ? choice.prompt : null,
    };
  });
  return options;
}

function normalizeConnector(connectorValue: unknown): Record<string, any> {
  const connector = isRecord(connectorValue) ? { ...connectorValue } : {};
  if (!Array.isArray(connector.options)) {
    const route = typeof connector.route === "string" ? connector.route.trim() : "";
    const localRoutes = new Set([
      "home", "agent", "history", "favorites", "settings", "converter", "currency",
      "plan", "plan_workspace_manage", "plan_compare", "calendar", "widget_manager",
    ]);
    const calculatorRoute = /^calculator\/(standard|compound_interest|loan|mortgage|roi|break_even|profit_margin|discount|percentage|date_diff|unit_converter)$/.test(route);
    connector.options = [{
      id: typeof connector.connectorId === "string" ? connector.connectorId : "local_module",
      name: typeof connector.providerName === "string" ? connector.providerName : "DexCalc",
      reason: typeof connector.summary === "string" ? connector.summary : "",
      actionLabel: typeof connector.actionLabel === "string" ? connector.actionLabel : null,
      isSupportedInApp: localRoutes.has(route) || calculatorRoute,
      isConnected: connector.status === "connected",
    }];
  }
  return connector;
}

function normalizedDownload(block: Record<string, any>): Record<string, any> {
  const name = typeof block.name === "string" ? block.name : "download";
  const mime = typeof block.mime === "string" ? block.mime : "application/octet-stream";
  const extension = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const allowedFormats = new Set(["pdf","md","txt","csv","json","html","docx","xlsx","pptx"]);
  const explicitFormat = typeof block.format === "string" && allowedFormats.has(block.format)
    ? block.format : null;
  const format = explicitFormat ?? (mime.toLowerCase() === "application/pdf" ? "pdf" : extension || null);
  const isPdf = format === "pdf";
  const fileName = isPdf && !/\.pdf$/i.test(name) ? name.replace(/\.[^.]+$/, "") + ".pdf" : name;
  const artifactId = block.artifactId ?? null;
  return {
    title: block.title ?? name,
    description: block.description ?? block.fallbackText ?? null,
    artifactId,
    fileName,
    mimeType: isPdf ? "application/pdf" : mime,
    // Inline binary payloads (e.g. a PDF) are base64; labelling them utf8 makes the client write base64 text.
    encoding: !artifactId && block.encoding === "base64" ? "base64" : "utf8",
    content: artifactId ? null : (typeof block.content === "string" && block.content ? block.content : null),
    format,
    byteSize: typeof block.byteSize === "number" ? block.byteSize : 0,
    downloadUrl: block.downloadUrl ?? null,
    downloadExpiresInSeconds: typeof block.downloadExpiresInSeconds === "number" ? block.downloadExpiresInSeconds : 0,
  };
}

function normalizedWebsite(block: Record<string, any>): Record<string, any> {
  const entryFile = typeof block.entryFile === "string" ? block.entryFile : "index.html";
  const files = (Array.isArray(block.files) ? block.files : []).filter(isRecord).map((file) => {
    const content = typeof file.content === "string" ? file.content : "";
    return {
      path: file.path,
      mimeType: file.mime ?? file.mimeType ?? "text/plain",
      isEntry: file.path === entryFile,
      byteSize: typeof file.byteSize === "number" ? file.byteSize : new TextEncoder().encode(content).length,
      content,
    };
  });
  return {
    title: block.title ?? "Website",
    description: block.description ?? "",
    entryFile,
    devices: Array.isArray(block.devices) ? block.devices : [],
    artifactId: block.artifactId ?? null,
    previewUrl: block.previewUrl ?? null,
    downloadUrl: block.downloadUrl ?? null,
    fileCount: block.fileCount ?? files.length,
    byteSize: block.byteSize ?? 0,
    downloadExpiresInSeconds: block.downloadExpiresInSeconds ?? 0,
    html: typeof block.html === "string" ? block.html : "",
    files,
  };
}

function normalizedBundle(block: Record<string, any>): Record<string, any> {
  const entryFile = typeof block.entry === "string" ? block.entry : "";
  const files = (Array.isArray(block.files) ? block.files : []).filter(isRecord).map((file) => ({
    path: file.path,
    mimeType: file.mime ?? file.mimeType ?? "text/plain",
    isEntry: file.path === entryFile,
    byteSize: typeof file.byteSize === "number" ? file.byteSize
      : typeof file.size === "string" && /^\d+(?:\.\d+)?\s*B$/i.test(file.size)
        ? Math.round(Number.parseFloat(file.size)) : typeof file.content === "string" ? new TextEncoder().encode(file.content).length : 0,
  }));
  return {
    artifactId: block.artifactId ?? null,
    title: block.title ?? block.name ?? "Project bundle",
    projectName: block.name ?? "Project bundle",
    description: block.description ?? null,
    entryFile,
    fileCount: block.fileCount ?? files.length,
    byteSize: block.byteSize ?? 0,
    downloadUrl: block.downloadUrl ?? null,
    downloadExpiresInSeconds: block.downloadExpiresInSeconds ?? 0,
    files,
  };
}

function normalizeBlock(block: Record<string, any>, context: AndroidRendererAdapterContext): Record<string, any> | null {
  const rawType = typeof block.type === "string" ? block.type.toLowerCase() : "paragraph";
  const type = BLOCK_ALIASES[rawType] ?? rawType;
  const next: Record<string, any> = { ...block, type };

  if (type === "heading") {
    if (typeof next.level === "number") next.level = String(next.level);
    copyIfMissing(next, "text", next.label ?? next.title);
    copyIfMissing(next, "subtitle", null);
    copyIfMissing(next, "body", null);
  } else if (type === "paragraph") {
    copyIfMissing(next, "text", next.markdown ?? next.body ?? next.content);
  } else if (type === "list") {
    copyIfMissing(next, "badgeText", null);
    copyIfMissing(next, "listStyle", null);
  } else if (type === "table" || type === "checklist") {
    copyIfMissing(next, "badgeText", null);
  } else if (type === "code" && isRecord(next.codeBlock)) {
    next.code = next.codeBlock.content;
    next.language = next.codeBlock.language;
    next.fileName = next.codeBlock.fileName ?? null;
    delete next.codeBlock;
  } else if (type === "interactive_calculator") {
    const converted = normalizeInteractiveCalculator(next, context);
    if (!converted) return null;
    next.interactiveCalculator = converted;
    delete next.calculator;
  } else if (type === "chart") {
    next.chart = normalizeChart(next.chart);
    copyIfMissing(next, "badgeText", null);
  } else if (type === "diagram") {
    next.diagram = normalizeDiagram(next.diagram, next.title);
  } else if (type === "calculation_card") {
    const calculation = isRecord(next.calculation) ? { ...next.calculation } : {};
    const calculatorId = typeof calculation.calculatorId === "string" ? calculation.calculatorId.toUpperCase() : "";
    const run = findToolOutput(context, "calc.run", calculatorId);
    if (run) {
      if (run.primaryResult !== undefined) calculation.primaryValue = String(run.primaryResult);
      if (typeof run.primaryLabel === "string") calculation.primaryLabel = run.primaryLabel;
      if (typeof run.calculatorTitle === "string") calculation.calculatorTitle = run.calculatorTitle;
      if (Array.isArray(run.supportingMetrics)) {
        calculation.supportingMetrics = run.supportingMetrics.filter(isRecord).map((metric: Record<string, any>, index: number) => ({
          id: typeof metric.id === "string" ? metric.id : `supporting_metric_${index + 1}`,
          label: String(metric.label ?? ""),
          value: String(metric.value ?? metric.formattedValue ?? ""),
          unit: metric.unit ?? null,
          comparison: metric.comparison ?? null,
          trend: ["up", "down", "flat"].includes(metric.trend) ? metric.trend : "unknown",
          description: metric.description ?? null,
        }));
      }
    }
    calculation.calculatorId = calculatorId || calculation.calculatorId;
    calculation.savedCalculationId = typeof calculation.savedCalculationId === "string" ? calculation.savedCalculationId : null;
    next.calculation = calculation;
    next.actions = normalizeActions(next.actions);
    copyIfMissing(next, "badgeText", null);
  } else if (type === "plan_preview") {
    next.actions = normalizeActions(next.actions);
    copyIfMissing(next, "badgeText", null);
  } else if (type === "schedule_preview") {
    const schedule = isRecord(next.schedule) ? { ...next.schedule } : {};
    schedule.startAtMillis = getScheduleStartAtMillis(context, String(schedule.scheduleId ?? ""));
    next.schedule = schedule;
    next.actions = normalizeActions(next.actions);
    copyIfMissing(next, "badgeText", null);
  } else if (type === "action_buttons") {
    next.actions = normalizeActions(next.actions);
  } else if (type === "partial_result" && isRecord(next.partial)) {
    // Android maps the canonical reason enum to its own visible label.
  } else if (type === "svg_illustration" && isRecord(next.illustration)) {
    // Model-written markup is sanitized here, the last step before it reaches a phone.
    const svg = sanitizeSvg(typeof next.illustration.svg === "string" ? next.illustration.svg : "");
    const altText = typeof next.illustration.altText === "string" ? next.illustration.altText.slice(0, 400) : "";
    if (svg) {
      const ratio = Number(next.illustration.aspectRatio);
      next.illustration = {
        svg,
        altText,
        caption: typeof next.illustration.caption === "string" ? next.illustration.caption.slice(0, 300) : null,
        aspectRatio: Number.isFinite(ratio) ? Math.min(2.5, Math.max(0.5, ratio)) : 1.5,
      };
    } else {
      next.type = "paragraph";
      next.text = altText || (typeof next.fallbackText === "string" ? next.fallbackText : "The illustration could not be displayed.");
      delete next.illustration;
    }
  } else if (type === "html_card" && isRecord(next.htmlCard)) {
    const card = sanitizeHtmlCard(
      typeof next.htmlCard.html === "string" ? next.htmlCard.html : "",
      typeof next.htmlCard.css === "string" ? next.htmlCard.css : null,
    );
    const altText = typeof next.htmlCard.altText === "string" ? next.htmlCard.altText.slice(0, 400) : "";
    if (card) {
      const height = Math.round(Number(next.htmlCard.heightDp));
      next.htmlCard = {
        html: card.html,
        css: card.css,
        altText,
        caption: typeof next.htmlCard.caption === "string" ? next.htmlCard.caption.slice(0, 300) : null,
        heightDp: Number.isFinite(height) ? Math.min(640, Math.max(120, height)) : 280,
      };
    } else {
      next.type = "paragraph";
      next.text = altText || (typeof next.fallbackText === "string" ? next.fallbackText : "The preview could not be displayed.");
      delete next.htmlCard;
    }
  } else if (type === "media_list" && isRecord(next.mediaList)) {
    next.mediaList = normalizeMediaList(next.mediaList);
    if (!Array.isArray((next.mediaList as Record<string, unknown>).items) || ((next.mediaList as Record<string, unknown>).items as unknown[]).length === 0) {
      next.type = "paragraph";
      next.text = typeof next.fallbackText === "string" && next.fallbackText ? next.fallbackText : "The list could not be displayed.";
      delete next.mediaList;
    }
  } else if (type === "images") {
    const gallery = isRecord(next.imageGallery) ? next.imageGallery
      : isRecord(next.images) ? next.images
      : Array.isArray(next.images) ? { images: next.images } : null;
    if (gallery) {
      next.images = {
        query: typeof gallery.query === "string" ? gallery.query : "",
        isSample: gallery.isSample === true,
        images: Array.isArray(gallery.images) ? gallery.images : [],
      };
      delete next.imageGallery;
    }
  } else if (type === "citation" && isRecord(next.citation)) {
    next.citation = normalizeCitation(next.citation);
  } else if (type === "options" && isRecord(next.options)) {
    next.options = normalizeOptions(next.options);
  } else if (type === "map" && isRecord(next.map)) {
    const map = { ...next.map };
    if (!Array.isArray(map.locations) && Array.isArray(map.stops)) map.locations = map.stops;
    map.locations = Array.isArray(map.locations) ? map.locations.map((location: unknown) => {
      if (!isRecord(location)) return location;
      return { ...location, placeId: null };
    }) : [];
    next.map = map;
  } else if (type === "sports" && isRecord(next.sports)) {
    next.sports = { ...next.sports, providerConnected: next.sports.providerConnected ?? next.sports.providerConfigured ?? false };
  } else if (type === "election" && isRecord(next.election)) {
    next.election = {
      ...next.election,
      race: next.election.race ?? next.election.raceTitle ?? null,
      providerConnected: next.election.providerConnected ?? next.election.providerConfigured ?? false,
    };
  } else if (type === "connector" && isRecord(next.connector)) {
    next.connector = normalizeConnector(next.connector);
  } else if (type === "website") {
    next.website = normalizedWebsite(next);
    for (const key of ["description", "html", "entryFile", "files", "devices", "height", "artifactId", "previewUrl", "downloadUrl", "fileCount", "byteSize", "downloadExpiresInSeconds"]) delete next[key];
  } else if (type === "download") {
    next.download = normalizedDownload(next);
    for (const key of ["name", "mime", "size", "content", "url", "artifactId", "downloadUrl", "byteSize", "downloadExpiresInSeconds", "encoding", "description", "format", "sourceFormat"]) delete next[key];
  } else if (type === "bundle") {
    next.bundle = normalizedBundle(next);
    for (const key of ["name", "entry", "files", "artifactId", "previewUrl", "downloadUrl", "fileCount", "byteSize", "downloadExpiresInSeconds", "description"]) delete next[key];
  } else if (type === "document_reference") {
    const doc = isRecord(next.documentReference) ? next.documentReference : {};
    const upload = doc.resourceType === "upload" && typeof doc.uploadId === "string" && doc.uploadId.length > 0 && doc.artifactId == null;
    const artifact = doc.resourceType === "artifact" && typeof doc.artifactId === "string" && doc.artifactId.length > 0 && doc.uploadId == null;
    if (!upload && !artifact) return null;
    next.documentReference = {
      resourceType: doc.resourceType,
      artifactId: doc.artifactId ?? null,
      uploadId: doc.uploadId ?? null,
      title: doc.title ?? null,
      fileName: doc.fileName ?? null,
      mimeType: doc.mimeType ?? null,
      sizeBytes: doc.sizeBytes ?? null,
      pageCount: doc.pageCount ?? null,
      subtitle: doc.subtitle ?? null,
      description: doc.description ?? null,
      excerpt: doc.excerpt ?? null,
      section: doc.section ?? null,
      page: doc.page ?? null,
      createdAt: doc.createdAt ?? null,
    };
  }
  return next;
}

export function normalizeAndroidRendererResponse(
  value: Record<string, unknown>,
  context: AndroidRendererAdapterContext = {},
): Record<string, unknown> {
  const blocks = Array.isArray(value.blocks)
    ? value.blocks.filter(isRecord).map((block) => normalizeBlock(block, context)).filter((block): block is Record<string, any> => block !== null)
    : [];
  const suggestions = Array.isArray(value.continuationSuggestions)
    ? value.continuationSuggestions
    : Array.isArray(value.continuationChips) ? value.continuationChips : [];
  const normalizedSuggestions = suggestions.filter(isRecord).map((suggestion) => ({
    id: suggestion.id,
    label: suggestion.label,
    prompt: suggestion.prompt,
    iconType: suggestion.iconType ?? null,
  }));
  return {
    ...value,
    schemaVersion: typeof value.schemaVersion === "string" ? value.schemaVersion
      : typeof value.version === "string" ? value.version : "1.0",
    blocks,
    continuationSuggestions: normalizedSuggestions,
    continuationChips: normalizedSuggestions,
  };
}


/** Image-and-text list used for inline pictures beside points. Only https images survive; sizes and lengths are bounded. */
export function normalizeMediaList(raw: Record<string, unknown>): Record<string, unknown> {
  const httpsUrl = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    try { const url = new URL(value.trim()); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
  };
  const text = (value: unknown, max: number): string => typeof value === "string" ? value.trim().slice(0, max) : "";
  const items = (Array.isArray(raw.items) ? raw.items : []).filter(isRecord).map((item, index) => ({
    id: text(item.id, 60) || `media-${index + 1}`,
    title: text(item.title, 160),
    text: text(item.text, 600),
    imageUrl: httpsUrl(item.imageUrl),
    imageAlt: text(item.imageAlt, 200),
    sourceUrl: httpsUrl(item.sourceUrl),
    sourceLabel: text(item.sourceLabel, 80) || null,
    badge: text(item.badge, 40) || null,
    size: ["small", "medium", "large"].includes(String(item.size)) ? String(item.size) : "small",
  })).filter((item) => item.title || item.text).slice(0, 24);
  return { layout: raw.layout === "feature" ? "feature" : "thumbnails", items };
}

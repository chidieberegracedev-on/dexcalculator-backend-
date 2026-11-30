import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(resolve(root, "docs/DEXCALC_AGENT_RESPONSE_V1.schema.json"), "utf8"));

function validate(candidate, value, path) {
  if (candidate.anyOf) {
    const matched = candidate.anyOf.some((part) => {
      try {
        validate(part, value, path);
        return true;
      } catch {
        return false;
      }
    });
    if (!matched) throw new Error(path + ": no anyOf branch matched");
    return;
  }
  if (candidate.enum && !candidate.enum.includes(value)) throw new Error(path + ": enum mismatch");
  if (candidate.type === "null") {
    if (value !== null) throw new Error(path + ": expected null");
    return;
  }
  if (candidate.type === "string" && typeof value !== "string") throw new Error(path + ": expected string");
  if (candidate.type === "integer" && !Number.isInteger(value)) throw new Error(path + ": expected integer");
  if (candidate.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error(path + ": expected finite number");
  if (candidate.type === "boolean" && typeof value !== "boolean") throw new Error(path + ": expected boolean");
  if (candidate.type === "array") {
    if (!Array.isArray(value)) throw new Error(path + ": expected array");
    value.forEach((item, index) => validate(candidate.items, item, path + "[" + index + "]"));
    return;
  }
  if (candidate.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(path + ": expected object");
    const properties = candidate.properties || {};
    const keys = Object.keys(properties);
    const required = candidate.required || [];
    assert.equal(candidate.additionalProperties, false, path + ": all objects must reject undeclared fields");
    assert.deepEqual([...required].sort(), [...keys].sort(), path + ": strict objects must require every declared field");
    for (const key of required) {
      if (!(key in value)) throw new Error(path + ": missing required field " + key);
    }
    for (const key of Object.keys(value)) {
      if (!(key in properties)) throw new Error(path + ": unexpected field " + key);
    }
    for (const [key, child] of Object.entries(properties)) validate(child, value[key], path + "." + key);
  }
}

const variants = schema.properties.blocks.items.anyOf;
const findBlock = (name) => variants.find((variant) => variant.properties.type.enum[0] === name);
for (const name of ["website_preview", "file_artifact"]) {
  assert.ok(findBlock(name), "missing schema block " + name);
}
assert.deepEqual(schema.properties.version.enum, ["1.0"]);

const base = { title: null, fallbackText: null };
const makeEnvelope = (blocks) => ({
  version: "1.0",
  schemaVersion: "1.0",
  mode: "answer",
  title: null,
  summaryText: "Artifact ready.",
  blocks,
  continuationSuggestions: [],
  continuationChips: [],
  isPartial: false,
  partialReason: null,
});

const website = {
  id: "website-block-1",
  type: "website_preview",
  ...base,
  website: {
    title: "Northstar Advisory",
    description: "A generated business website.",
    entryFile: "index.html",
    files: [{ path: "index.html", contentType: "text/html", content: "<!doctype html><html><body><h1>Northstar</h1></body></html>" }],
    artifactId: null,
    fileCount: 0,
    previewUrl: null,
    downloadUrl: null,
    downloadExpiresInSeconds: 0,
  },
};
const file = {
  id: "file-block-1",
  type: "file_artifact",
  ...base,
  file: {
    title: "Business brief",
    description: "Markdown brief.",
    fileName: "business-brief.md",
    contentType: "text/markdown",
    content: "# Business brief",
    artifactId: null,
    downloadUrl: null,
    byteSize: 0,
    downloadExpiresInSeconds: 0,
  },
};
validate(schema, makeEnvelope([website, file]), "$");

const chartBlock = {
  id: "chart-interactive-1",
  type: "chart",
  title: "Monthly cash flow",
  description: "Illustrative monthly values.",
  fallbackText: "A monthly cash-flow chart.",
  chart: {
    chartType: "line",
    xAxisLabel: "Month",
    yAxisLabel: "Amount",
    valuePrefix: "$",
    valueSuffix: "",
    legendVisible: true,
    series: [{
      id: "series-main",
      label: "Net cash flow",
      points: [
        { label: "Jan", value: 1200, xValue: null, secondaryValue: null },
        { label: "Feb", value: 1450, xValue: null, secondaryValue: null },
        { label: "Mar", value: 1675, xValue: null, secondaryValue: null }
      ]
    }],
    headline: "$1,675",
    takeaway: "Cash flow increased over the three-month sample.",
    xLabels: ["Jan", "Feb", "Mar"],
    isSample: true,
    lineStyle: "smooth",
    showPointMarkers: true,
    showAreaFill: true,
    interaction: {
      inspectable: true,
      showStatistics: true,
      showRangeSelector: false,
      allowDataEditing: true,
      rangeOptions: ["ALL"],
      defaultRange: "ALL"
    }
  }
};
const diagramBlock = {
  id: "diagram-flow-1",
  type: "diagram",
  title: "Invoice approval flow",
  fallbackText: "An invoice approval process diagram.",
  diagram: {
    label: "Invoice approval flow",
    highlight: "approve",
    isSample: false,
    layout: { direction: "LR", spacing: "comfortable", allowPanZoom: true, showMiniMap: false },
    groups: [{
      id: "review",
      label: "Review",
      description: "Initial validation and approval decision.",
      tone: "neutral",
      nodeIds: ["receive", "validate", "approve"]
    }],
    nodes: [
      { id: "receive", text: "Receive invoice", description: "Capture supplier invoice details.", groupId: "review", category: "input", status: "completed", x: 100, y: 500, icon: "file" },
      { id: "validate", text: "Validate", description: "Check totals and required fields.", groupId: "review", category: "process", status: "active", x: 500, y: 500, icon: "calculator" },
      { id: "approve", text: "Approve", description: "Authorised reviewer confirms payment.", groupId: "review", category: "decision", status: "unknown", x: 900, y: 500, icon: "shield" }
    ],
    edges: [
      { from: "receive", to: "validate", label: "Captured", directed: true, relation: "flow", status: "completed" },
      { from: "validate", to: "approve", label: "Checks pass", directed: true, relation: "conditional", status: "active" }
    ]
  }
};
validate(schema, makeEnvelope([website, file, chartBlock, diagramBlock]), "$visualizations");

const multiSeriesChart = structuredClone(chartBlock);
multiSeriesChart.id = "chart-comparison-1";
multiSeriesChart.chart.series.push({
  id: "series-target",
  label: "Target",
  points: [
    { label: "Jan", value: 1300, xValue: null, secondaryValue: null },
    { label: "Feb", value: 1400, xValue: null, secondaryValue: null },
    { label: "Mar", value: 1500, xValue: null, secondaryValue: null }
  ]
});
multiSeriesChart.chart.legendVisible = true;
multiSeriesChart.chart.interaction = {
  inspectable: true,
  showStatistics: true,
  showRangeSelector: true,
  allowDataEditing: false,
  rangeOptions: ["3M", "6M", "12M", "ALL"],
  defaultRange: "3M"
};
validate(schema, makeEnvelope([multiSeriesChart]), "$multiSeriesChart");

const nodeLabels = [
  "User request", "Parse intent", "Validate inputs",
  "Plan workflow", "Select data sources", "Build execution plan",
  "Read calculator", "Read calendar", "Read saved plans",
  "Calculate result", "Validate result", "Prepare preview",
  "Compose response", "Persist action", "Return confirmation"
];
const groupLabels = [
  ["Input", "User input and context"],
  ["Planner", "Intent analysis and plan"],
  ["Tools", "Trusted app data and calculation tools"],
  ["Builder", "Validation and output preparation"],
  ["Output", "Persisted result and user response"]
];
const largeDiagramBlock = {
  id: "diagram-agent-flow-15",
  type: "diagram",
  title: "DexCalc agent execution flow",
  fallbackText: "A 15-node agent workflow with five logical groups.",
  diagram: {
    label: "Agent execution",
    highlight: "n12",
    isSample: false,
    layout: { direction: "LR", spacing: "comfortable", allowPanZoom: true, showMiniMap: true },
    groups: groupLabels.map((group, index) => ({
      id: "group-" + (index + 1), label: group[0], description: group[1],
      tone: index === 3 ? "positive" : "neutral",
      nodeIds: [0,1,2].map((offset) => "n" + (index * 3 + offset + 1))
    })),
    nodes: nodeLabels.map((label, index) => ({
      id: "n" + (index + 1),
      text: label,
      description: "Stage " + (index + 1) + " of the request execution lifecycle.",
      groupId: "group-" + (Math.floor(index / 3) + 1),
      category: ["input","process","decision","process","tool","process","tool","tool","tool","process","decision","process","output","data","output"][index],
      status: index < 10 ? "completed" : index === 10 || index === 11 ? "active" : "idle",
      x: (index % 3) * 400 + 100,
      y: Math.floor(index / 3) * 100 + 100,
      icon: index === 0 ? "user" : index === 6 || index === 7 || index === 8 ? "calculator" : "other"
    })),
    edges: nodeLabels.slice(0, -1).map((_, index) => ({
      from: "n" + (index + 1),
      to: "n" + (index + 2),
      label: index === 2 ? "Plan ready" : null,
      directed: true,
      relation: index === 2 ? "dependency" : "flow",
      status: index < 10 ? "completed" : index === 10 ? "active" : "idle"
    })).concat([{
      from: "n3", to: "n4", label: "Inputs valid", directed: true, relation: "conditional", status: "completed"
    }])
  }
};
validate(schema, makeEnvelope([largeDiagramBlock]), "$largeDiagram");



const materializedWebsite = structuredClone(website);
materializedWebsite.website.files = [];
materializedWebsite.website.artifactId = "e93c1c2f-6f2e-4ce1-a12d-04c2a5c6b145";
materializedWebsite.website.fileCount = 1;
materializedWebsite.website.previewUrl = "https://dexcalculator-backend.vercel.app/api/v1/agent/artifacts/preview?artifactId=e93c1c2f-6f2e-4ce1-a12d-04c2a5c6b145&token=short-lived";
materializedWebsite.website.downloadUrl = "https://storage.example/signed.zip";
materializedWebsite.website.downloadExpiresInSeconds = 3600;
const materializedFile = structuredClone(file);
materializedFile.file.content = "";
materializedFile.file.artifactId = "a6e3c39b-5d2e-4d4e-a6e9-6f880ef781d0";
materializedFile.file.downloadUrl = "https://storage.example/signed.md";
materializedFile.file.byteSize = 256;
materializedFile.file.downloadExpiresInSeconds = 3600;
validate(schema, makeEnvelope([materializedWebsite, materializedFile]), "$materialized");


// Canonical Agent Block Spec Stage 3 blocks. Source payloads are validated before
// artifact persistence; materialized payloads are validated after source is stripped.
const canonicalWebsite = {
  id: "website-1", type: "website", title: "NeuraFlow landing page",
  fallbackText: "A responsive website preview.",
  description: "Responsive product landing page.",
  html: "<!doctype html><html><head><style>body{font-family:system-ui}</style></head><body><h1>NeuraFlow</h1></body></html>",
  entryFile: "index.html",
  files: [{ path: "styles/site.css", mime: "text/css", content: "body{margin:0}" }],
  devices: ["phone", "tablet", "desktop"], height: null,
  artifactId: null, previewUrl: null, downloadUrl: null,
  fileCount: 0, byteSize: 0, downloadExpiresInSeconds: 0
};
const canonicalDownload = {
  id: "download-1", type: "download", title: "HTML source", fallbackText: "Download the HTML file.",
  name: "landing-page.html", format: "html", sourceFormat: "html", mime: "text/html", size: "0 B",
  content: "<!doctype html><html><body><h1>Hello</h1></body></html>", encoding: "utf8",
  url: null, artifactId: null, downloadUrl: null, byteSize: 0, downloadExpiresInSeconds: 0
};
const canonicalBundle = {
  id: "bundle-1", type: "bundle", title: "Website project", fallbackText: "Download the source project.",
  name: "website-project.zip", entry: "index.html",
  files: [
    { path: "index.html", mime: "text/html", size: "0 B", content: "<!doctype html><html><body><h1>Project</h1></body></html>" },
    { path: "assets/site.css", mime: "text/css", size: "0 B", content: "body{margin:0}" },
    { path: "scripts/app.js", mime: "application/javascript", size: "0 B", content: "document.title='Project'" }
  ],
  artifactId: null, previewUrl: null, downloadUrl: null,
  fileCount: 0, byteSize: 0, downloadExpiresInSeconds: 0
};
validate(schema, makeEnvelope([canonicalWebsite, canonicalDownload, canonicalBundle]), "$canonicalStage3");

const materializedWebsiteBlock = structuredClone(canonicalWebsite);
materializedWebsiteBlock.html = "";
materializedWebsiteBlock.files = [{ path: "styles/site.css", mime: "text/css", content: "" }];
materializedWebsiteBlock.artifactId = "bde3e3b8-73e3-49a9-91d4-b7c26cc5f7d0";
materializedWebsiteBlock.previewUrl = "https://dexcalculator-backend.vercel.app/api/v1/agent/artifacts/preview?artifactId=bde3e3b8-73e3-49a9-91d4-b7c26cc5f7d0&token=short-lived";
materializedWebsiteBlock.downloadUrl = "https://storage.example/signed.zip";
materializedWebsiteBlock.fileCount = 2;
materializedWebsiteBlock.byteSize = 280;
materializedWebsiteBlock.downloadExpiresInSeconds = 3600;

const materializedDownloadBlock = structuredClone(canonicalDownload);
materializedDownloadBlock.content = "";
materializedDownloadBlock.size = "56 B";
materializedDownloadBlock.artifactId = "c9bcf0eb-597b-461d-9a0d-ded865a54f9d";
materializedDownloadBlock.downloadUrl = "https://storage.example/signed.html";
materializedDownloadBlock.byteSize = 56;
materializedDownloadBlock.downloadExpiresInSeconds = 3600;

const materializedBundleBlock = structuredClone(canonicalBundle);
materializedBundleBlock.files = canonicalBundle.files.map((item) => ({ ...item, content: "" }));
materializedBundleBlock.artifactId = "f5f39e8d-ea0a-4626-884c-b4e0c9e17c53";
materializedBundleBlock.previewUrl = "https://dexcalculator-backend.vercel.app/api/v1/agent/artifacts/preview?artifactId=f5f39e8d-ea0a-4626-884c-b4e0c9e17c53&token=short-lived";
materializedBundleBlock.downloadUrl = "https://storage.example/signed-project.zip";
materializedBundleBlock.fileCount = 3;
materializedBundleBlock.byteSize = 320;
materializedBundleBlock.downloadExpiresInSeconds = 3600;
validate(schema, makeEnvelope([materializedWebsiteBlock, materializedDownloadBlock, materializedBundleBlock]), "$materializedStage3");


const interactiveCalculatorBlock = {
  id: "interactive-calculator-compound-growth",
  type: "interactive_calculator",
  title: "Compound growth",
  fallbackText: "An interactive compound-growth calculator.",
  calculator: {
    calculatorId: "COMPOUND",
    calculatorTitle: "Compound growth",
    description: "Explore how monthly contributions, rate and time affect the projected value.",
    currencyCode: "USD",
    inputs: [
      { id: "principal", label: "Principal", control: "slider", value: 10000, min: 100, max: 1000000, step: 1000, unit: null, valuePrefix: "$", valueSuffix: "", precision: 0 },
      { id: "years", label: "Years", control: "slider", value: 10, min: 1, max: 40, step: 1, unit: "years", valuePrefix: "", valueSuffix: "", precision: 0 },
      { id: "annualRatePercent", label: "Rate", control: "slider", value: 8.5, min: 1, max: 15, step: 0.5, unit: null, valuePrefix: "", valueSuffix: "%", precision: 1 },
      { id: "monthlyContribution", label: "Monthly", control: "slider", value: 300, min: 50, max: 2000, step: 50, unit: null, valuePrefix: "$", valueSuffix: "", precision: 0 }
    ],
    fixedInputs: [
      { key: "compoundingFrequency", value: "12" },
      { key: "currencySymbol", value: "$" }
    ],
    result: {
      id: "futureValue",
      label: "Result",
      unit: null,
      valuePrefix: "$",
      valueSuffix: "",
      precision: 0
    }
  }
};
validate(schema, makeEnvelope([interactiveCalculatorBlock]), "$interactiveCalculator");

console.log("Agent response contract validation passed: interactive calculators, legacy artifacts, canonical website/download/bundle, charts and diagrams.");
console.log("Agent response contract validation passed: website_preview and file_artifact input/materialized payloads.");

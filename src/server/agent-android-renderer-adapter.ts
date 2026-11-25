/**
 * Compatibility adapter for dexcalc.android.renderer.v1.
 *
 * Model output is validated against the backend's strict contract first. This
 * adapter then exposes the canonical Android DTO fields while preserving the
 * legacy/backend fields and Batch 1 website_preview/file_artifact extensions.
 */
export const ANDROID_RENDERER_CONTRACT_VERSION = "dexcalc.android.renderer.v1";

const BLOCK_ALIASES: Record<string, string> = {
  h: "heading", text: "paragraph", markdown: "paragraph", p: "paragraph",
  cite: "citation", flow: "diagram", canvas: "diagram", architecture_diagram: "diagram",
  opts: "options", check: "checklist", imgs: "images", score: "sports", elect: "election",
  conn: "connector", interactivecalculatorblock: "interactive_calculator", calc: "interactive_calculator",
  calculator_widget: "interactive_calculator", interactive_calc: "interactive_calculator",
  website_block: "website", websiteblock: "website", web_artifact: "website", html_preview: "website",
  download_block: "download", downloadblock: "download", file_download: "download", artifact_download: "download",
  bundle_block: "bundle", bundleblock: "bundle", multi_file_bundle: "bundle", project_bundle: "bundle",
  calculation: "calculation_card", plan_card: "plan_preview", schedule_card: "schedule_preview",
  copy: "copy_card", warning: "partial_result", error: "error_card",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function copyIfMissing(target: Record<string, unknown>, key: string, value: unknown): void {
  if (target[key] === undefined && value !== undefined) target[key] = value;
}

function normalizeActions(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((action) => {
    if (!isRecord(action)) return action;
    const actionType = typeof action.actionType === "string" ? action.actionType
      : typeof action.kind === "string" ? action.kind
      : typeof action.type === "string" ? action.type : undefined;
    const normalized: Record<string, unknown> = { ...action };
    if (actionType) normalized.actionType = actionType;
    if (actionType === "copy_text") copyIfMissing(normalized, "copyText", action.text);
    return normalized;
  });
}

function normalizeBlock(block: Record<string, unknown>): Record<string, unknown> {
  const rawType = typeof block.type === "string" ? block.type.toLowerCase() : "paragraph";
  const type = BLOCK_ALIASES[rawType] ?? rawType;
  const next: Record<string, unknown> = { ...block, type };

  if (typeof next.level === "number") next.level = String(next.level);
  if (Array.isArray(next.actions)) next.actions = normalizeActions(next.actions);

  if (type === "heading") {
    copyIfMissing(next, "text", next.label ?? next.title);
  } else if (type === "paragraph") {
    copyIfMissing(next, "text", next.markdown ?? next.body ?? next.content);
  } else if (type === "code" && isRecord(next.codeBlock)) {
    copyIfMissing(next, "code", next.codeBlock.code ?? next.codeBlock.content);
    copyIfMissing(next, "language", next.codeBlock.language);
  } else if (type === "interactive_calculator" && !isRecord(next.interactiveCalculator) && isRecord(next.calculator)) {
    const calculator = next.calculator;
    const inputs = Array.isArray(calculator.inputs) ? calculator.inputs : calculator.initialInputs;
    next.interactiveCalculator = {
      ...calculator,
      title: calculator.calculatorTitle ?? calculator.title ?? next.title ?? null,
      description: calculator.description ?? null,
      currency: calculator.currencyCode ?? calculator.currency ?? null,
      inputs: Array.isArray(inputs) ? inputs.map((input) => {
        if (!isRecord(input)) return input;
        return {
          ...input,
          key: input.key ?? input.id ?? input.name ?? "",
          type: input.type ?? input.control ?? "slider",
          initialValue: input.initialValue ?? input.defaultValue ?? input.value ?? null,
        };
      }) : [],
    };
  } else if (type === "images") {
    // Android's AgentImagesCardData is a nested object: { query, isSample, images[] }.
    // The backend wire contract names the same payload imageGallery.
    const gallery = isRecord(next.imageGallery) ? next.imageGallery
      : isRecord(next.images) ? next.images
      : Array.isArray(next.images) ? { images: next.images } : null;
    if (gallery) {
      next.images = {
        query: typeof gallery.query === "string" ? gallery.query : "",
        isSample: gallery.isSample === true,
        images: Array.isArray(gallery.images) ? gallery.images : [],
      };
    }
  } else if (type === "citation" && isRecord(next.citation)) {
    const citation = { ...next.citation };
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
        };
      });
    }
    next.citation = citation;
  } else if (type === "options" && isRecord(next.options)) {
    const options = { ...next.options };
    const choices = Array.isArray(options.choices) ? options.choices
      : Array.isArray(options.items) ? options.items : [];
    options.choices = choices.map((choice, index) => {
      if (typeof choice === "string") {
        return { id: `option_${index + 1}`, text: choice, detail: null, selected: false, prompt: null };
      }
      if (!isRecord(choice)) return choice;
      return {
        id: typeof choice.id === "string" ? choice.id : `option_${index + 1}`,
        text: typeof choice.text === "string" ? choice.text
          : typeof choice.label === "string" ? choice.label : "",
        detail: typeof choice.detail === "string" ? choice.detail
          : typeof choice.description === "string" ? choice.description : null,
        selected: choice.selected === true || choice.recommended === true,
        prompt: typeof choice.prompt === "string" ? choice.prompt : null,
      };
    });
    next.options = options;
  } else if (type === "map" && isRecord(next.map)) {
    const map = { ...next.map };
    if (!Array.isArray(map.locations) && Array.isArray(map.stops)) map.locations = map.stops;
    next.map = map;
  } else if (type === "sports" && isRecord(next.sports)) {
    const sports = { ...next.sports };
    copyIfMissing(sports, "providerConnected", sports.providerConfigured);
    next.sports = sports;
  } else if (type === "election" && isRecord(next.election)) {
    const election = { ...next.election };
    copyIfMissing(election, "race", election.raceTitle);
    copyIfMissing(election, "providerConnected", election.providerConfigured);
    next.election = election;
  } else if (type === "connector" && isRecord(next.connector)) {
    const connector = { ...next.connector };
    if (!Array.isArray(connector.options)) {
      const route = typeof connector.route === "string" ? connector.route.trim() : "";
      const supportedLocalRoutes = new Set([
        "home", "agent", "history", "favorites", "settings", "converter", "currency",
        "plan", "plan_workspace_manage", "plan_compare", "calendar", "widget_manager",
      ]);
      const isCalculatorRoute = /^calculator\/(standard|compound_interest|loan|mortgage|roi|break_even|profit_margin|discount|percentage|date_diff|unit_converter)$/.test(route);
      connector.options = [{
        id: typeof connector.connectorId === "string" ? connector.connectorId : "local_module",
        name: typeof connector.providerName === "string" ? connector.providerName : "DexCalc",
        reason: typeof connector.summary === "string" ? connector.summary : "",
        actionLabel: typeof connector.actionLabel === "string" ? connector.actionLabel : null,
        isSupportedInApp: supportedLocalRoutes.has(route) || isCalculatorRoute,
        isConnected: connector.status === "connected",
      }];
    }
    next.connector = connector;
  } else if (type === "website" && !isRecord(next.website)) {
    next.website = {
      artifactId: next.artifactId ?? null,
      title: next.title ?? "Website",
      description: next.description ?? "",
      entryFile: next.entryFile ?? "index.html",
      html: next.html ?? "",
      css: next.css ?? null,
      js: next.js ?? null,
      files: Array.isArray(next.files) ? next.files.map((file) => {
        if (!isRecord(file)) return file;
        return { ...file, mimeType: file.mimeType ?? file.contentType ?? file.mime ?? "text/plain" };
      }) : [],
      allowScripts: true,
      heightDp: next.heightDp ?? next.height ?? 320,
      versionLabel: null,
      previewUrl: next.previewUrl ?? null,
      downloadUrl: next.downloadUrl ?? null,
    };
  } else if (type === "download" && !isRecord(next.download)) {
    next.download = {
      artifactId: next.artifactId ?? null,
      fileName: next.fileName ?? next.name ?? "download",
      mimeType: next.mimeType ?? next.mime ?? "application/octet-stream",
      content: next.content ?? null,
      downloadUrl: next.downloadUrl ?? next.url ?? null,
      byteSize: next.byteSize ?? next.sizeBytes ?? null,
      encoding: next.encoding ?? "utf-8",
      storagePath: next.storagePath ?? null,
    };
  } else if (type === "bundle" && !isRecord(next.bundle)) {
    const files = Array.isArray(next.files) ? next.files.map((file) => {
      if (!isRecord(file)) return file;
      return { ...file, mimeType: file.mimeType ?? file.mime ?? "text/plain", sizeBytes: file.sizeBytes ?? file.size ?? null };
    }) : [];
    next.bundle = {
      artifactId: next.artifactId ?? null,
      bundleName: next.bundleName ?? next.name ?? "Project bundle",
      title: next.title ?? null,
      entryFile: next.entryFile ?? next.entry ?? null,
      format: "zip",
      files,
      downloadUrl: next.downloadUrl ?? null,
      previewUrl: next.previewUrl ?? null,
      totalBytes: next.totalBytes ?? next.byteSize ?? null,
    };
  }
  return next;
}

export function normalizeAndroidRendererResponse(value: Record<string, unknown>): Record<string, unknown> {
  const blocks = Array.isArray(value.blocks) ? value.blocks.filter(isRecord).map(normalizeBlock) : [];
  const suggestions = Array.isArray(value.continuationSuggestions)
    ? value.continuationSuggestions
    : Array.isArray(value.continuationChips) ? value.continuationChips : [];
  return {
    ...value,
    schemaVersion: typeof value.schemaVersion === "string" ? value.schemaVersion
      : typeof value.version === "string" ? value.version : "1.0",
    blocks,
    continuationSuggestions: suggestions,
    continuationChips: suggestions,
  };
}

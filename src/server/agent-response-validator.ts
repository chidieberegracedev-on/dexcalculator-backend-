import Ajv, { type AnySchema, type ValidateFunction } from "ajv";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "./agent-response-contract.js";

const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new WeakMap<object, ValidateFunction>();
const defaultSchema = AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as AnySchema;
const defaultValidator = ajv.compile(defaultSchema);
validators.set(defaultSchema as object, defaultValidator);

export interface AgentResponseValidation {
  valid: boolean;
  errors: string[];
}

function getValidator(schema: AnySchema): ValidateFunction {
  const key = schema as object;
  const cached = validators.get(key);
  if (cached) return cached;
  const compiled = ajv.compile(schema);
  validators.set(key, compiled);
  return compiled;
}

function normalizedHttps(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function phraseWordCount(value: string): number {
  return value.trim().split(/\s+/u).filter(Boolean).length;
}

function sanitizeMarkdownLinks(value: string, allowedSources: Set<string>): string {
  return value.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+[^)]*)?\)/g, (whole, phrase: string, rawUrl: string) => {
    const normalized = normalizedHttps(rawUrl);
    if (!normalized || !allowedSources.has(normalized)
      || phraseWordCount(phrase) < 3 || phraseWordCount(phrase) > 8) {
      return phrase;
    }
    return whole;
  });
}

/**
 * Keep inline cited links consistent with the response's own citation blocks.
 * Invalid, non-HTTPS, unlisted, or sentence-length links are rendered as plain text.
 */
export function sanitizeCitedMarkdownLinks<T>(value: T): T {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const response = value as Record<string, unknown>;
  const blocks = Array.isArray(response.blocks) ? response.blocks : [];
  const allowedSources = new Set<string>();
  for (const block of blocks) {
    if (!block || typeof block !== "object" || Array.isArray(block)) continue;
    const record = block as Record<string, unknown>;
    if (record.type !== "citation") continue;
    const citation = record.citation && typeof record.citation === "object" && !Array.isArray(record.citation)
      ? record.citation as Record<string, unknown> : record;
    const sources = Array.isArray(citation.sources) ? citation.sources : [];
    for (const source of sources) {
      if (!source || typeof source !== "object" || Array.isArray(source)) continue;
      const url = (source as Record<string, unknown>).url;
      if (typeof url === "string") {
        const normalized = normalizedHttps(url);
        if (normalized) allowedSources.add(normalized);
      }
    }
  }

  const textKeys = new Set(["text", "body", "detail", "fallbackText", "caption", "subtitle", "message", "summaryText"]);
  const walk = (node: unknown, codeContext = false, key = ""): unknown => {
    if (typeof node === "string") {
      return !codeContext && textKeys.has(key) ? sanitizeMarkdownLinks(node, allowedSources) : node;
    }
    if (Array.isArray(node)) return node.map((item) => walk(item, codeContext, key));
    if (!node || typeof node !== "object") return node;
    const record = node as Record<string, unknown>;
    const isCode = codeContext || record.type === "code" || record.type === "code_block";
    const result: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(record)) {
      if (childKey === "url" || childKey === "domain" || childKey === "mime" || childKey === "fileName") {
        result[childKey] = child;
      } else if (!isCode && childKey === "rows" && Array.isArray(child)) {
        result[childKey] = child.map((row) => Array.isArray(row)
          ? row.map((cell) => typeof cell === "string" ? sanitizeMarkdownLinks(cell, allowedSources) : cell)
          : walk(row, false, childKey));
      } else {
        result[childKey] = walk(child, isCode, childKey);
      }
    }
    return result;
  };
  return walk(value) as T;
}

export function validateAgentResponse(
  value: unknown,
  schema: AnySchema = defaultSchema,
): AgentResponseValidation {
  const validate = getValidator(schema);
  const valid = validate(value) === true;
  return {
    valid,
    errors: valid
      ? []
      : (validate.errors ?? []).map((error) => {
          const location = error.instancePath || "$";
          return `${location} ${error.message ?? "is invalid"}`;
        }).slice(0, 30),
  };
}


/** Remove structurally valid but content-empty cards before Android adaptation. */
export function pruneEmptyBlocks<T extends Record<string, unknown>>(value: T): T {
  const next: Record<string, unknown> = { ...value };
  const original = Array.isArray(next.blocks) ? next.blocks : [];
  const blocks = original.filter((raw): raw is Record<string, unknown> =>
    typeof raw === "object" && raw !== null && !Array.isArray(raw),
  ).filter((block) => {
    const nonEmpty = (value: unknown): boolean => typeof value === "string" && value.trim().length > 0;
    switch (block.type) {
      case "table":
        return Array.isArray(block.headers) && block.headers.length > 0
          && Array.isArray(block.rows) && block.rows.length > 0;
      case "paragraph":
      case "heading":
        return nonEmpty(block.text);
      case "list":
        return Array.isArray(block.items) && block.items.length > 0;
      case "checklist": {
        const checklist = block.checklist;
        return typeof checklist === "object" && checklist !== null && !Array.isArray(checklist)
          && Array.isArray((checklist as Record<string, unknown>).items)
          && ((checklist as Record<string, unknown>).items as unknown[]).length > 0;
      }
      case "chart": {
        const chart = block.chart;
        if (typeof chart !== "object" || chart === null || Array.isArray(chart)) return false;
        const series = (chart as Record<string, unknown>).series;
        return Array.isArray(series) && series.length > 0
          && series.some((item) => typeof item === "object" && item !== null && !Array.isArray(item)
            && Array.isArray((item as Record<string, unknown>).points)
            && ((item as Record<string, unknown>).points as unknown[]).length > 0);
      }
      case "diagram": {
        const diagram = block.diagram;
        return typeof diagram === "object" && diagram !== null && !Array.isArray(diagram)
          && Array.isArray((diagram as Record<string, unknown>).nodes)
          && ((diagram as Record<string, unknown>).nodes as unknown[]).length > 0;
      }
      case "metrics":
        return Array.isArray(block.metrics) && block.metrics.length > 0;
      case "options": {
        const options = block.options;
        return typeof options === "object" && options !== null && !Array.isArray(options)
          && Array.isArray((options as Record<string, unknown>).choices)
          && ((options as Record<string, unknown>).choices as unknown[]).length > 0;
      }
      case "svg_illustration": {
        const illustration = block.illustration;
        return typeof illustration === "object" && illustration !== null && !Array.isArray(illustration)
          && typeof (illustration as Record<string, unknown>).svg === "string"
          && ((illustration as Record<string, unknown>).svg as string).trim().length > 0;
      }
      case "html_card": {
        const card = block.htmlCard;
        return typeof card === "object" && card !== null && !Array.isArray(card)
          && typeof (card as Record<string, unknown>).html === "string"
          && ((card as Record<string, unknown>).html as string).trim().length > 0;
      }
      case "media_list": {
        const media = block.mediaList;
        return typeof media === "object" && media !== null && !Array.isArray(media)
          && Array.isArray((media as Record<string, unknown>).items)
          && ((media as Record<string, unknown>).items as unknown[]).length > 0;
      }
      case "copy_card": {
        const copy = block.copy;
        return typeof copy === "object" && copy !== null && !Array.isArray(copy)
          && nonEmpty((copy as Record<string, unknown>).text);
      }
      case "code": {
        const code = block.codeBlock;
        return typeof code === "object" && code !== null && !Array.isArray(code)
          && nonEmpty((code as Record<string, unknown>).content);
      }
      default:
        return true;
    }
  });

  const summary = typeof next.summaryText === "string" && next.summaryText.trim()
    ? next.summaryText.trim()
    : "Here is the result.";
  if (!blocks.length) {
    blocks.push({
      id: "pruned-empty-fallback",
      type: "paragraph",
      text: summary,
      tone: "normal",
      title: null,
      fallbackText: summary,
    });
  } else if (blocks[0].type !== "paragraph" && blocks[0].type !== "heading") {
    blocks.unshift({
      id: "pruned-opening-paragraph",
      type: "paragraph",
      text: summary,
      tone: "normal",
      title: null,
      fallbackText: summary,
    });
  }
  next.blocks = blocks;
  return next as T;
}

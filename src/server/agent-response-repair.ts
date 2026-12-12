// Deterministic clean-up applied to a validated model response before it is sent to Android.
// It removes blocks that would render as empty cards and makes sure the reply opens with text.
type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const hasText = (value: unknown): boolean => typeof value === "string" && value.trim().length > 0;
const nonEmptyArray = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

/** True when a block would show nothing useful on screen. */
export function isEmptyBlock(block: unknown): boolean {
  if (!isRecord(block)) return true;
  switch (block.type) {
    case "paragraph":
    case "heading":
      return !hasText(block.text);
    case "table":
      return !nonEmptyArray(block.headers) || !nonEmptyArray(block.rows);
    case "list":
    case "checklist": {
      const source = block.type === "checklist" && isRecord(block.checklist) ? block.checklist : block;
      return !nonEmptyArray(source.items);
    }
    case "metrics":
      return !nonEmptyArray(block.metrics);
    case "code":
      return !isRecord(block.codeBlock) || !hasText(block.codeBlock.content);
    case "copy_card":
      return !isRecord(block.copy) || !hasText(block.copy.text);
    case "svg_illustration":
      return !isRecord(block.illustration) || !hasText(block.illustration.svg);
    case "html_card":
      return !isRecord(block.htmlCard) || !hasText(block.htmlCard.html);
    case "media_list":
      return !isRecord(block.mediaList) || !nonEmptyArray(block.mediaList.items);
    case "chart": {
      const series = isRecord(block.chart) && Array.isArray(block.chart.series) ? block.chart.series : [];
      return !series.some((item) => isRecord(item) && nonEmptyArray(item.points));
    }
    case "diagram":
      return !isRecord(block.diagram) || !nonEmptyArray(block.diagram.nodes);
    case "options":
      return !isRecord(block.options) || !nonEmptyArray(block.options.choices);
    case "draft": {
      const variants = isRecord(block.draft) && Array.isArray(block.draft.variants) ? block.draft.variants : [];
      return !variants.some((item) => isRecord(item) && hasText(item.body));
    }
    default:
      return false;
  }
}

const TEXT_OPENERS = new Set(["paragraph", "heading", "partial_result", "error_card"]);

function duplicateKey(block: unknown): string {
  if (!isRecord(block)) return "";
  const { id: _id, fallbackText: _fallback, ...rest } = block;
  return JSON.stringify(rest);
}

/**
 * Drops empty blocks and exact duplicates (the model sometimes emits the same card twice),
 * and makes the reply open with text. `onRemoved` receives the block types that were dropped.
 */
export function repairResponseBlocks<T extends JsonRecord>(
  response: T,
  onRemoved?: (types: string[]) => void,
): T {
  if (!Array.isArray(response.blocks)) return response;
  const summary = hasText(response.summaryText) ? String(response.summaryText).trim() : "";
  const removed: string[] = [];
  const seenContent = new Set<string>();
  let blocks = (response.blocks as unknown[]).filter((block) => {
    const type = isRecord(block) ? String(block.type ?? "unknown") : "unknown";
    if (isEmptyBlock(block)) {
      removed.push(`${type}:empty`);
      return false;
    }
    const key = duplicateKey(block);
    if (key && seenContent.has(key)) {
      removed.push(`${type}:duplicate`);
      return false;
    }
    if (key) seenContent.add(key);
    return true;
  });
  if (removed.length && onRemoved) onRemoved(removed);

  const leadParagraph = (text: string): JsonRecord => ({
    id: "paragraph_lead", type: "paragraph", text, tone: "normal", title: null, fallbackText: null,
  });

  if (!blocks.length) {
    blocks = [leadParagraph(summary || "I couldn't put together a useful answer for that. Could you tell me a bit more?")];
  } else if (summary && isRecord(blocks[0]) && !TEXT_OPENERS.has(String(blocks[0].type))) {
    // Android only shows summaryText when the reply does not open with text, so give it a real
    // opening paragraph instead of letting a card appear with no context.
    blocks = [leadParagraph(summary), ...blocks];
  }

  const seen = new Set<string>();
  blocks = blocks.map((block, index) => {
    if (!isRecord(block)) return block;
    let id = hasText(block.id) ? String(block.id) : `${String(block.type ?? "block")}_${index + 1}`;
    while (seen.has(id)) id = `${id}_${index + 1}`;
    seen.add(id);
    return id === block.id ? block : { ...block, id };
  });
  return { ...response, blocks };
}

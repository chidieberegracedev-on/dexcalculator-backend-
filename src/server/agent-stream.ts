/**
 * Token streaming helpers.
 *
 * The model answers with strict JSON ({"summaryText": ..., "blocks": [...]}). While it is still being
 * generated we repair the truncated JSON, pull out the readable text of the paragraph/heading blocks and
 * hand it to a throttled writer, so the phone can show the answer as it is written.
 */

type Cut = { index: number; stack: string[] };

/** Closes a truncated JSON document so it parses. Returns null when nothing sensible can be recovered. */
export function parsePartialJson(raw: string): unknown | null {
  const stack: string[] = [];
  const cuts: Cut[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") { inString = true; continue; }
    if (ch === "{") { stack.push("}"); cuts.push({ index: i + 1, stack: [...stack] }); }
    else if (ch === "[") { stack.push("]"); cuts.push({ index: i + 1, stack: [...stack] }); }
    else if (ch === "}" || ch === "]") stack.pop();
    else if (ch === ",") cuts.push({ index: i, stack: [...stack] });
  }

  const tryParse = (text: string): unknown | null => {
    try { return JSON.parse(text); } catch { return null; }
  };

  let candidate = raw;
  if (inString) {
    if (escaped) candidate = candidate.slice(0, -1);
    candidate += "\"";
  }
  const direct = tryParse(candidate + [...stack].reverse().join(""));
  if (direct !== null) return direct;

  for (let k = cuts.length - 1, attempts = 0; k >= 0 && attempts < 8; k -= 1, attempts += 1) {
    const cut = cuts[k]!;
    const parsed = tryParse(raw.slice(0, cut.index) + [...cut.stack].reverse().join(""));
    if (parsed !== null) return parsed;
  }
  return null;
}

/** The readable answer so far: paragraph and heading text in order, as light Markdown. */
export function extractStreamableText(raw: string): string {
  const parsed = parsePartialJson(raw);
  if (typeof parsed !== "object" || parsed === null) return "";
  const blocks = (parsed as { blocks?: unknown }).blocks;
  if (!Array.isArray(blocks)) return "";
  const parts: string[] = [];
  for (const block of blocks) {
    if (typeof block !== "object" || block === null) continue;
    const record = block as { type?: unknown; text?: unknown };
    if (typeof record.text !== "string" || !record.text.trim()) continue;
    if (record.type === "paragraph") parts.push(record.text);
    else if (record.type === "heading") parts.push(`## ${record.text}`);
  }
  return parts.join("\n\n");
}

/** Calls `write` with the full text so far, at most every `minIntervalMs`, only when it has grown. */
export function createThrottledTextWriter(args: {
  write: (text: string) => Promise<void>;
  minIntervalMs?: number;
  minGrowthChars?: number;
  now?: () => number;
}) {
  const now = args.now ?? Date.now;
  const minInterval = args.minIntervalMs ?? 180;
  const minGrowth = args.minGrowthChars ?? 8;
  let lastText = "";
  let lastAt = Number.NEGATIVE_INFINITY;
  let pending: Promise<void> = Promise.resolve();

  const send = (text: string): void => {
    lastText = text;
    lastAt = now();
    pending = pending.then(() => args.write(text)).catch(() => undefined);
  };
  return {
    push(text: string): void {
      if (!text || text === lastText) return;
      if (now() - lastAt < minInterval && text.length - lastText.length < minGrowth * 4) return;
      if (text.length - lastText.length < 1) return;
      send(text);
    },
    async flush(text?: string): Promise<void> {
      if (text && text !== lastText) send(text);
      await pending;
    },
  };
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Reads an OpenAI Responses SSE stream, reporting the accumulated output text, and returns the final response. */
export async function readResponsesStream<T>(
  httpResponse: Response,
  onOutputText: (rawSoFar: string) => void,
): Promise<{ finalResponse: T; outputText: string }> {
  if (!httpResponse.body) throw new Error("OPENAI_STREAM_MISSING");
  const reader = httpResponse.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let outputText = "";
  let finalResponse: T | null = null;
  let failure: string | null = null;

  const consume = (source: string): void => {
    const data = source.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
    if (!data || data === "[DONE]") return;
    let event: any;
    try { event = JSON.parse(data); } catch { return; }
    if (!event || typeof event.type !== "string") return;
    if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
      outputText += event.delta;
      onOutputText(outputText);
    } else if (event.type === "response.completed" && event.response) {
      finalResponse = event.response as T;
    } else if (event.type === "response.failed" || event.type === "error" || event.type === "response.incomplete") {
      failure = String(event?.error?.message ?? event?.response?.incomplete_details?.reason ?? event.type).slice(0, 300);
      // An incomplete response still carries the partial output; let the caller decide.
      if (event.response) finalResponse = event.response as T;
    }
  };

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let boundary = /\r?\n\r?\n/.exec(buffer);
      while (boundary && boundary.index !== undefined) {
        consume(buffer.slice(0, boundary.index));
        buffer = buffer.slice(boundary.index + boundary[0].length);
        boundary = /\r?\n\r?\n/.exec(buffer);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
  } finally {
    reader.releaseLock();
  }
  if (!finalResponse) throw new Error(`OPENAI_STREAM_FAILED: ${failure ?? "no completed response"}`);
  return { finalResponse, outputText };
}

export type { FetchLike };

import { createHash } from "node:crypto";

const PROMPT_CACHE_KEY_PREFIX = "dc2_";
const PROMPT_CACHE_KEY_MAX_LENGTH = 64;

/** Builds a stable OpenAI prompt-cache key that always respects the API's 64-character limit. */
export function createPromptCacheKey(route: string, skillIds: string[]): string {
  const identity = JSON.stringify({ route, skills: [...new Set(skillIds)].sort() });
  const digestLength = PROMPT_CACHE_KEY_MAX_LENGTH - PROMPT_CACHE_KEY_PREFIX.length;
  const digest = createHash("sha256").update(identity).digest("hex").slice(0, digestLength);
  return `${PROMPT_CACHE_KEY_PREFIX}${digest}`;
}

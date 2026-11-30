/**
 * Resolve the thread for a message submission with an idempotency key.
 *
 * A retry must return to the thread that owns the original clientMessageId,
 * even when the client lost the threadId after a timeout. An explicitly
 * different thread is a conflicting submission and must not create a new one.
 */
export function resolveIdempotentSubmissionThreadId(
  existingThreadId: string | null | undefined,
  requestedThreadId: string | null | undefined,
): string | null {
  const existing = typeof existingThreadId === "string" && existingThreadId.trim()
    ? existingThreadId
    : null;
  const requested = typeof requestedThreadId === "string" && requestedThreadId.trim()
    ? requestedThreadId
    : null;

  if (existing && requested && existing !== requested) {
    throw new Error("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST");
  }

  return existing ?? requested;
}

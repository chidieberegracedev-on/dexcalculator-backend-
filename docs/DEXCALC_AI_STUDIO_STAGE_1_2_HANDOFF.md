# DexCalc AI Studio Handoff — Stage 1 and Stage 2

**Purpose:** Implement the Android response models and Jetpack Compose renderers against the backend's negotiated v1.1 contract. This file is an addendum to the existing four-stage DexCalc AI Output Expansion brief.

## Source of truth

Use these repository files as the exact wire contract:

- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1_1.md` — human-readable contract and examples.
- `docs/DEXCALC_AGENT_RESPONSE_V1_1.schema.json` — strict machine-readable JSON Schema.
- `docs/DEXCALC_AGENT_RESPONSE_BLOCKS_V1.md` — existing v1.0 Android contract; preserve compatibility.

Do not copy the generic Agent Block Spec's snake_case keys into the DexCalc API. DexCalc uses camelCase.

## Implementation requirements

1. Inspect the current `AgentModels.kt`, `AgentApiClient.kt`, `AgentApiService.kt`, `AgentRepository.kt`, and `AgentResponseRenderer.kt` before changing code.
2. Preserve all v1.0 deserialization and rendering. Add v1.1 support without breaking existing persisted conversations or older backend responses.
3. Model the v1.1 response envelope and each block as typed Kotlin data classes/sealed variants. Preserve the exact JSON discriminator `type`, camelCase field names, nullability, and enum values in the v1.1 contract.
4. Every v1.1 block has `id`, `type`, and nullable `fallbackText`. Use `fallbackText` only when that block cannot be rendered; do not render it as duplicate prose when the block renders normally.
5. Render blocks in server-supplied array order. Unknown block types should fall back to `fallbackText` if present, otherwise be skipped safely. A malformed block must not break the rest of the answer.
6. Keep ordinary assistant prose as ordinary prose. Do not force cards, headings, checklists, chips, or fixed block ordering into normal conversation.
7. Use the exact Inter family and weights 400/500/600/700 for response content. Code is monospace. Keep Agent Lab response visual tokens scoped to the response content.
8. Do not modify the existing composer/typing bar, attachment controls, exact sync/star icon (artwork, position, dimensions, colour, animation, timing or visibility), or surrounding chat navigation.
9. Keep approval requests outside model-generated blocks. Continue to render only trusted top-level `pendingApprovals[]` using the existing approval flow.
10. Code blocks are display-only. Never execute code in the native chat tree.
11. Options selection, draft copy/edit and recipe serving adjustments must operate on actual block data. Actions must not claim persistence or send messages until the actual action succeeds.
12. Provider-backed `map`, `sports`, `election`, `images`, and `connector` renderers may be built and tested with clearly labelled test fixtures, but production UI must not show fabricated live data or pretend those providers are connected. The current backend intentionally suppresses these block types until verified provider integrations exist.

## Version negotiation

The backend remains on v1.0 by default. Add support for this optional request property:

```json
{
  "clientContext": {
    "agentResponseSchemaVersion": "1.1"
  }
}
```

Do not send `agentResponseSchemaVersion: "1.1"` from normal production requests until all v1.1 response models and renderers are implemented and tested. Keep the default at v1.0 during development. Once the app is ready, enable v1.1 opt-in through one explicit app configuration/feature gate; do not silently change the default for older builds.

The v1.1 schema includes the existing 14 v1.0 block types plus:

- `code_block`
- `citation`
- `diagram`
- `options`
- `draft`
- `recipe`
- `map`
- `sports`
- `election`
- `images`
- `connector`

The exact required properties for all 25 types are in the JSON Schema. Do not add Android-only required fields to the server response contract. UI-only state such as a currently selected option or adjusted recipe serving count should remain local state.

## Stage boundaries

Implement only the combined Stage 1 and Stage 2 scope from the supplied implementation brief. Do not implement HTML preview, WebView execution, downloadable website artifacts, file hosting or deployment in this task; those belong to Stage 3. Do not perform a broad chat-shell redesign or Stage 4 release-wide refactor.

## Required verification report

At completion, report:

- Exact Kotlin files changed.
- Which block types decode and render from real backend responses versus local fixtures.
- Confirmation that v1.0 responses still decode.
- Tests and Gradle commands actually run, with exact results.
- Whether the app sends v1.1 opt-in or remains on v1.0.
- Screenshot comparison confirming the composer and exact sync/star indicator are unchanged.
- Any provider-backed blocks still unavailable.

Do not claim a test, action, preview, copy, download or persistence success unless it actually completed.

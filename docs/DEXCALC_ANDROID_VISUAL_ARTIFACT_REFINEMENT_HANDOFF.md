# Archived: DexCalc Android Visual & Website Preview Refinement Handoff v1.0

This document is retained for history only. Its website block naming and some preview-toolbar instructions are superseded.

**Use this current source of truth for all new Android work:**
- `docs/DEXCALC_AI_STUDIO_VISUALS_AND_PREVIEW_V2.md`

The current wire contract uses:
- `chart` and `diagram` with the expanded fields in `docs/DEXCALC_AGENT_RESPONSE_V1.schema.json`.
- Canonical Stage 3 artifact blocks: `website`, `download`, and `bundle`.
- Backward-compatible legacy blocks: `website_preview` and `file_artifact`.

The v2 handoff defines the expanded chart interactions, structured diagram rendering, approved Claude-style website preview layout, private artifact APIs, WebView security requirements, Android download behaviour and regression acceptance criteria.

Protected UI remains unchanged: the existing AI chat shell, composer, attachment controls, exact sparkle/thinking animation, chat navigation, bundled Inter typography and all existing Stage 1/2 renderers.

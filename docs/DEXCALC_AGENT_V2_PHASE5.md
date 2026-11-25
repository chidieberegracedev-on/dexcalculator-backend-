# DexCalc Agent V2 — Phase 5: Skill Manager

## Scope delivered

Phase 5 turns the seven route skills from a hard-coded catalogue into versioned, loadable repository packages.

### Skill packages

Each skill now lives at `skills/{skill-id}/skill.md` with front matter for:
- Stable ID, display name, version and description
- Supported routes and trigger phrases
- Required Android tool IDs and required context
- Per-skill allowed tools and response block types
- Prompt-module metadata and a bounded instruction token budget

The seven packages are:
- `calculator-workflows`
- `financial-planning`
- `plans-and-scheduling`
- `document-analysis`
- `visual-output`
- `artifact-builder`
- `app-control`

The build runs `scripts/generate-agent-skills.mjs` before type-checking. The generator validates the front matter and emits `src/server/agent-skills.generated.ts`. The generated registry is checked in so normal runtime imports do not read arbitrary files.

### Activation and prompt loading

- Route selection remains deterministic-first and uses the existing eight-route planner.
- A skill is activated only when its route matches and every required device tool and context capability is present.
- The selected route's allowed tools are intersected with the active skill's allowlist, the device's advertised tools and the existing explicit-write-intent filter.
- The route response block set is intersected with the active skill's allowed block types, retaining `heading` and the universal `partial_result` / `error_card` fallbacks.
- Only active skill instructions are appended to the route prompt. Inactive skill bodies are not sent.
- The route plan persists skill IDs, versions and deterministic activation reasons. The backend logs `skill_activated` with version, reason, allowed tools, blocks and token budget. The earlier `skill_loaded` event is also retained for compatibility.
- No client-provided field can add a tool beyond the canonical backend allowlist.

### Registry API

The existing authenticated endpoint remains:

`GET /api/v1/agent/skills`

It returns the seven packages and their requirements. To evaluate device readiness, the Android client may supply comma-separated query values:

`GET /api/v1/agent/skills?availableToolIds=calc.list,calc.get_schema,calc.run&availableContextIds=availableCalculatorIds`

Each skill reports `readiness` (`enabled`, `disabled` or `unknown`), `enabledForDevice`, and missing prerequisites. The endpoint is private and uses `Cache-Control: private, no-store`.

### Android tool argument schemas — imported from the Android registry

The Android-owned `AgentLocalToolRegistry` source was supplied and parsed directly. The backend now carries a validation mirror for all 50 canonical tool IDs and their 135 parameters, including required fields, declared types, numeric bounds, static enums, shared calendar creation parameters and risk classifications.

- Root tool arguments reject unknown fields; required parameters, types and numeric bounds are validated before any request is queued for Android.
- Dynamic enums are sourced from device context rather than invented on the server: `availableCalculatorIds`, `supportedRoutes`, `supportedPlanTypes`, `supportedScheduleTypes`, `supportedCurrencyCodes` and `supportedTaxCountries`. If a required dynamic list is missing, the server rejects that call and asks the model to repair it once.
- `calc.run` and `calc.save` also validate the engine-specific input constraints present in Android's `validateCalculatorInputs`.
- Invalid tool arguments are never emitted as pending Android requests. The model receives a structured validation result for one correction attempt; a second invalid result becomes a safe user-facing fallback.
- The authenticated skills endpoint now returns `toolArgumentSchemas.status=ready`, the 50 per-tool schemas and the dynamic context keys. Optional comma-separated query fields can provide the current device lists for enum expansion.
- The four Android destructive tools retain backend-generated explicit approval requests. Android remains the final execution authority for local permissions, exact tool availability and execution outcomes.

The client must include the dynamic enum arrays in `clientContext` when they are available. `supportedTaxCountries` should contain supported preset names. When the tax calculator accepts country codes, the server additionally supports a `supportedTaxCountryCodes` context list.


## Database, hosting and compatibility

- No database migration is needed for this phase. Existing `agent_runs.skills`, run state and run-event tables are used.
- No new Vercel API function file is added; the existing `/api/v1/agent/skills` function is extended.
- No new external service, paid queue or paid plan is introduced.
- Existing Android tool execution remains on-device. The backend does not execute Android actions.
- Existing response envelope and block contracts remain additive and backward-compatible.
- `AGENT_V2` remains `false` by default; no Production flag is enabled.

## Verification

- Added Phase 5 unit tests for the seven packages, prerequisite gating, skill allowlists, explicit write intent, prompt loading, context detection, device readiness, all 50 Android argument schemas, risk-class parity, dynamic-enum fail-closed behavior, numeric bounds and calculator-specific validation.
- Added 12 Phase 5 route/skill evaluation fixtures and integrated them into the existing eval runner.
- Existing Phase 1 router tests were updated to reflect the new prerequisite gates.
- The character-based instruction bound (`tokenBudget * 4`) is a conservative prompt-size guard, not a provider-token measurement. No token savings, cache hit rate, p95 latency or dollar savings are claimed until paired runtime usage data is collected.
- Both linked Vercel Preview projects are **READY** on the reconciled Phase 5 head `e83ae0f3e8357b4ec59157fd42a29125a76e8b9f`.
- The build completed skill generation, TypeScript typecheck, response-contract validation, **69 unit tests** and **97 Phase 0–5 evaluations**.
- The authenticated registry endpoint has not yet been exercised by the Android app with live dynamic enum context.

## Rollout and rollback

Keep `AGENT_V2=false` until the Android client supplies the required dynamic enum context and authenticated Preview runtime acceptance is complete. Rollback is to leave the V2 flag disabled; the new skill packages and generated registry are inert with respect to the legacy runtime. No production data or existing memory/attachment tables are modified.

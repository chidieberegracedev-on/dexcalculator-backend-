# DexCalc Agent V2 — Phase 1

## Scope

This branch implements the Phase 1 router, prompt modules, response-schema subsets, Android tool subsets, model tier selection, and route evaluation coverage described in the DexCalc Agent Backend Blueprint.

## Request pipeline

1. Authenticate the user and create the existing run record.
2. Infer one of the eight routes: chat, calc, plan, schedule, document, visual, build, or app.
3. For ambiguous substantive requests only, ask the configured fast model to classify the route. If classification fails or returns an invalid route, retain the deterministic fallback.
4. Intersect the route's Android tool set with the device's advertised allowlist. The server never expands the device's capability list.
5. Load the stable core prompt plus only the route module and matching renderer modules.
6. Send only the route's response block variants plus the universal partial_result and error_card variants.
7. Persist the route plan in agent_run_state.provider_state and the route/model/skill/tool summary in agent_runs. Reuse the same plan for tool continuations and repair calls.
8. Return the activated skill IDs in the existing activeSkills response field and record planning/skill_loaded run events.

## Route policy

| Route | Model tier | Effort | Output budget | Skill |
| --- | --- | --- | ---: | --- |
| chat | fast | none | 1,200 | none |
| calc | fast | low | 1,500 | calculator-workflows |
| plan | main | medium | 2,500 | financial-planning |
| schedule | fast | low | 1,500 | plans-and-scheduling |
| document | main | medium | 3,000 | document-analysis |
| visual | fast | low | 2,500 | visual-output |
| build | build | medium | 12,000 | artifact-builder |
| app | fast | none | 800 | app-control |

Model IDs are configuration-based. OPENAI_FAST_MODEL_ID and OPENAI_BUILD_MODEL_ID fall back to OPENAI_MODEL_ID; no paid model or plan upgrade is required by this code.

## Compatibility and safeguards

- AGENT_V2 remains opt-in and defaults to false.
- Legacy request/response envelopes and all Android renderer block definitions remain in the canonical full schema.
- The route-filtered schema is sent only to the provider and used for server validation; no Android response fields or block structures are removed.
- Tool IDs are intersected with device capabilities; chat, document and build routes expose no Android tools.
- The default model path is unchanged when AGENT_V2=false.
- The existing public Vercel function surface is reused; no new api/** route file is added.
- No new paid Supabase, Vercel, queue, or hosting feature is required.

## Database migration

Adds nullable route/model and default-empty skills/tools columns to public.agent_runs. Existing rows remain valid. RLS and existing row policies remain unchanged; server writes use the existing service-role backend.

## Tests and evaluation

- Phase 0 tests and route-budget fixtures continue to run.
- Phase 1 tests cover route inference, attachment precedence, ambiguous classification fallback, tool intersection, explicit write intent, route schema filtering, schema-size reduction, prompt module isolation and route-plan persistence validation.
- evals/phase1.json has 34 scripted route cases.
- CI runs typecheck, response-contract validation, unit tests and both eval sets.

## Acceptance and measurement

The blueprint's Phase 1 target is a greeting input below 40% of the existing baseline input tokens while all routes pass. The schema-size test checks the chat schema is below 40% of the full schema by serialized character count; this is a proxy for schema payload size, not a measured token comparison. Actual provider input-token savings and cache share must be measured using paired baseline and V2 requests after Preview runtime credentials are present. No percentage token saving is claimed by this PR.

## Rollback

Set AGENT_V2=false in the relevant Preview environment to restore the existing runtime path. The additive run metadata columns and recorded route telemetry can remain in place. No production runtime change is enabled by this branch.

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

### Android tool argument schemas — blocked on source registry

The blueprint requires a strict JSON argument schema for every Android tool and server-side rejection of invalid arguments. The backend repository contains the 50 tool IDs and risk classifications, but it does not contain the actual Android `AgentLocalToolRegistry` definitions or parameter contracts.

I have not invented argument fields or required parameters. The registry endpoint marks `toolArgumentSchemas.status` as `awaiting_android_registry`. Current runtime validation continues to check the tool ID against the device/route allowlists and ensure arguments are a JSON object; it does **not** yet claim strict per-tool argument validation.

To complete this part, import the exact Android `AgentLocalToolRegistry` source (or a generated JSON export containing each tool ID, parameter JSON Schema, required fields and additional-properties policy). Phase 5 can then derive the backend validator from that source and add negative tests for every tool.

## Database, hosting and compatibility

- No database migration is needed for this phase. Existing `agent_runs.skills`, run state and run-event tables are used.
- No new Vercel API function file is added; the existing `/api/v1/agent/skills` function is extended.
- No new external service, paid queue or paid plan is introduced.
- Existing Android tool execution remains on-device. The backend does not execute Android actions.
- Existing response envelope and block contracts remain additive and backward-compatible.
- `AGENT_V2` remains `false` by default; no Production flag is enabled.

## Verification

- Added Phase 5 unit tests for the seven packages, prerequisite gating, skill allowlists, explicit write intent, prompt loading, context detection, device readiness and canonical tool IDs.
- Added 12 Phase 5 route/skill evaluation fixtures and integrated them into the existing eval runner.
- Existing Phase 1 router tests were updated to reflect the new prerequisite gates.
- The character-based instruction bound (`tokenBudget * 4`) is a conservative prompt-size guard, not a provider-token measurement. No token savings, cache hit rate, p95 latency or dollar savings are claimed until paired runtime usage data is collected.
- Preview CI / deployment validation is reported in the pull request after it runs.

## Rollout and rollback

Keep `AGENT_V2=false` until the Android registry schema integration and runtime acceptance are complete. Rollback is to leave the V2 flag disabled; the new skill packages and generated registry are inert with respect to the legacy runtime. No production data or existing memory/attachment tables are modified.

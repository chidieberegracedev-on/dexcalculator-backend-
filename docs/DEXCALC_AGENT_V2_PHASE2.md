# DexCalc Agent V2 — Phase 2

## Scope

Own conversation context, versioned rolling thread summaries, automatic titles and message parent links. This phase is additive and stays behind `AGENT_V2`.

## Context assembly

- The database message history is the source of truth for every new turn.
- New turns no longer pass a prior-turn `previous_response_id`; provider response chaining remains available only within one run's tool loop.
- The assembler loads the newest thread summary plus recent messages, excluding the current run's user message (which is appended as the current request).
- It retains up to the last six turns verbatim and trims oldest history first under a conservative estimated context budget.
- Summary data is injected as a separate developer input and is explicitly labelled as stored context, not instructions.
- Provider usage remains authoritative. The local token estimator is only a preflight trimming heuristic, not an exact tokenizer.

## Rolling summaries and titles

- Summaries are incremental and versioned in `agent_summaries`.
- Trigger conditions: at least 3,000 estimated tokens outside the last six turns, every eight uncovered user turns, or a resume after 24 hours (the 24-hour trigger is exposed in the helper and will be wired into resume-aware scheduling in a follow-up).
- Each summary retains goal, decisions, facts with evidence message IDs, open questions, artifacts, tool references, thread preferences and current state.
- Summary generation is best-effort and cannot fail a completed response.
- A concise title is generated once from the first user message; manually renamed titles are preserved.

## Message branching

- `agent_messages.parent_id` and `edited_at` are additive. Existing messages remain on the linear timeline with null parents.
- The migration provides the data model for edit/regenerate branching; no new Android edit/branch endpoint is introduced in this backend-only phase.

## Database

- Adds `agent_summaries` with versioning, ownership and a read-own RLS policy.
- Adds nullable `parent_id` and `edited_at` to `agent_messages`.
- Backend service-role writes only; authenticated users may read their own summary rows.
- Existing thread and message data is preserved.

## Acceptance / measurement

- Unit tests cover six-turn retention, summary placement, context-budget trimming, summary triggers and title validation.
- Context size is logged as an estimate only. The provider-reported usage ledger is still the source of truth for input and cached token counts.
- The 50-turn acceptance test verifies that old facts remain present in the summary while the prompt retains only the latest six turns.

## Rollback

- Set `AGENT_V2=false` to restore the legacy request assembly path.
- The additive columns and versioned summary rows can remain in the database unused.
- No production deployment or feature-flag change is made by this PR.

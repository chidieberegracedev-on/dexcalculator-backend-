# Android integration checklist

This checklist is the companion to `agent-api-v1.md`. Use it to connect the existing app without duplicating application logic.

## Audit before coding

Record exact source paths, symbols and call sites for:
- Application startup, MainActivity and navigation graph/routes.
- ViewModels and repositories for every domain.
- All Room entities, DAOs, converters and database migrations.
- Existing calculator engines and their input/output models.
- Plans, PlanItems, checklist items and progress functions.
- Calendar event/task/reminder/financial-date models, recurrence and due-date projections.
- History and saved-calculation persistence.
- Notifications, exact alarms, channels, receivers, services and permission flows.
- App widgets, RemoteViews/Glance providers, refresh receivers and widget preferences.
- Theme/settings and app-level navigation actions.

Do not infer implementation from visible screens. Cite exact source files and symbols.

## App-owned tool registry

Implement the registry as an explicit allowlist. Each tool definition must include:
- Stable tool ID and version.
- JSON argument schema and validation.
- Description for model selection.
- Risk category: read-only, reversible-write, or destructive/sensitive.
- Required local capabilities/permissions.
- Exact ViewModel/use-case/repository/engine call.
- Typed result and typed failure.
- Idempotency strategy for retries.

Do not expose raw DAO/SQL access to the model. Do not let the model select arbitrary class names, method names, navigation destinations or Android intents.

## Execution and approvals

- Read/search/navigation actions can execute immediately.
- Clear reversible writes may execute with a visible result and Undo where supported.
- Delete, overwrite, bulk update, account/security changes or other destructive actions require explicit approval.
- Runtime permissions remain user-controlled through Android system APIs. The agent cannot silently grant permissions.
- A timeout or process death must not produce a false success. Persist pending tool calls locally and reconcile them with backend run status after reconnecting.

## Network and authentication

Use a single backend client abstraction. The base URL must be build-configured, not hardcoded in ViewModels. Attach the current Supabase access token to every protected request. Refresh sessions through Supabase Auth; never use the publishable key as a substitute for a user token.

Use bounded timeouts, retry only safe/idempotent requests, and include a client-generated idempotency key where a retry could duplicate a write. Parse typed error envelopes and expose user-safe errors.

## UI

The agent's progress list must reflect actual network/tool events, not simulated model status. Render structured blocks using native Compose components. Never render untrusted model HTML or JavaScript inside a privileged WebView.

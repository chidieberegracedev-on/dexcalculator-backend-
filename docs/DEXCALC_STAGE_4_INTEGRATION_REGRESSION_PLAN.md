# DexCalc AI — New Stage 4: Integration and Regression Verification

**Scope:** final end-to-end verification of original Stages 1–3, now including new Stage 3 website and file artifacts. Do not add unrelated product features during this stage.

## Backend acceptance

- [ ] GET /api/health returns HTTP 200 and reports Supabase/OpenAI configured.
- [ ] Authenticated POST /api/v1/agent/start works with a real Supabase user JWT.
- [ ] Simple conversation uses the synchronous prose path and yields one assistant answer.
- [ ] Structured response version 1.0 validates against the current strict schema.
- [ ] All supported block types validate; unknown blocks are safely handled by Android fallback policy.
- [ ] Tool execution, continuation, approvals, cancellation and status polling pass.
- [ ] Attachments upload actual bytes, verify completion, and are passed to OpenAI.
- [ ] Generated website block materializes to private HTML preview + source ZIP.
- [ ] Generated file block materializes to private storage and resolves to a signed download.
- [ ] Preview token expires after 10 minutes; download URL expires after 60 minutes.
- [ ] Artifact IDs cannot be resolved by another user or another user's thread.
- [ ] Storage bucket is private; anon/authenticated cannot query artifact metadata.
- [ ] Preview CSP headers are present and native WebView bridge is not exposed.
- [ ] Vercel production deployment checks pass for the intended project.

## Android acceptance

- [ ] Composer, attachment menu, exact sync/star icon, history/new-chat controls and typography remain unchanged.
- [ ] Simple answers render naturally and do not force cards.
- [ ] Headings, paragraphs, lists, tables, code, citations, metrics, charts and diagrams render.
- [ ] Options, drafts, recipes, maps, images, sports, election and connector cards render only with valid fields/provider status.
- [ ] Website preview and file artifact cards render exactly once.
- [ ] Website sheet is approximately 90% screen height, preserves chat scroll position and handles loading/reload/close/errors.
- [ ] WebView has no native bridge, no file access and intercepts navigation.
- [ ] ZIP/file download works using signed URLs and link refresh after expiry.
- [ ] Dark and light themes remain readable with Inter and the existing accent system.
- [ ] Process recreation and conversation history retain artifact IDs and resolve fresh links.
- [ ] No duplicate assistant message bubbles, duplicate cards or repeated download starts.

## Release evidence to capture

1. Vercel production deployment URL and successful deployment ID.
2. /api/health response (exclude secrets).
3. Supabase migration list including artifact table and index migrations.
4. Supabase advisor results and confirmation of private Storage bucket.
5. Android unit-test count/result.
6. Debug and release build result.
7. Device screenshots/video of one successful website preview and one ZIP download.
8. A list of known limitations, provider-dependent cards and anything not physically verified.

**Release gate:** Do not call the full upgrade complete if production deployment is red, preview content can access native Android APIs, the storage bucket is public, a user can access another user's artifact, or the actual Android download/preview path has not been tested on a physical device.

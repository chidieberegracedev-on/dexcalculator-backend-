# DexCalc Account and Personalization API

This contract extends the existing Supabase `public.profiles` row (which already owns onboarding and display name data) with a preferred name and private avatar path; it does not create a parallel user profile table. It deliberately reuses the existing authenticated `/api/v1/agent/memory` Vercel function so the Hobby deployment remains within its existing 12-function budget. No new Vercel function is introduced.

All requests require the current Supabase access token:

```http
Authorization: Bearer <supabase_access_token>
Content-Type: application/json
```

All responses are private and sent with `Cache-Control: private, no-store`.

## Account profile

### Read profile

```http
GET /api/v1/agent/memory?mode=profile
```

Example response:

```json
{
  "ok": true,
  "profile": {
    "userId": "uuid",
    "email": "user@example.com",
    "displayName": "Ada Example",
    "preferredName": "Ada",
    "signInMethod": "google",
    "authProviders": ["google"],
    "avatarUrl": "https://...",
    "avatarSource": "google",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

- `displayName` is the user's account/profile name. Google name metadata seeds it on first profile read when available.
- `preferredName` is the name DexCalc AI should use when naturally addressing the user. It is independent of the display name and is included in Agent V2 context without requiring AI-memory consent.
- `signInMethod` is `google`, `email`, or `other`.
- Google avatar metadata is used only for a Google identity and only when it is HTTPS. Email/password users receive `avatarUrl: null` so Android can render its generic profile avatar.
- A user-uploaded avatar takes precedence over Google metadata. Uploaded avatars are held in a private bucket and exposed through short-lived signed read URLs.

### Update profile

```http
POST /api/v1/agent/memory
```

```json
{
  "action": "update_profile",
  "displayName": "Ada Example",
  "preferredName": "Ada"
}
```

At least one of `displayName` or `preferredName` is required. Display name is limited to 60 characters; preferred name is limited to 40 characters. Set `preferredName` to `null` or an empty string to clear it. Unknown fields are rejected.

## Profile image upload

The avatar bucket is private. Android should not send the image bytes through a Vercel function. Use the short-lived signed upload capability instead.

### 1. Request an upload URL

```json
{
  "action": "create_avatar_upload",
  "contentType": "image/jpeg",
  "byteSize": 245000
}
```

The response contains `bucket`, `path`, `token`, `signedUrl`, `contentType`, and `maxBytes`. The maximum image size is 5 MiB. Supported types are JPEG, PNG, WebP and AVIF. SVG and other active/document formats are rejected.

### 2. Upload from Android

Use the existing Supabase Kotlin Storage client with the returned bucket and the upload capability. Pass the selected image bytes to `uploadToSignedUrl(path = path, token = token, data = bytes)`. The generated path uses the verified image extension, which Storage can use to infer the content type. Do not persist the upload token. The token is a short-lived upload capability.

### 3. Complete the upload

```json
{
  "action": "complete_avatar_upload",
  "path": "<the exact path returned by create_avatar_upload>"
}
```

The backend verifies that the path belongs to the authenticated user, confirms the uploaded object exists, and checks its stored size and MIME type before making it the active profile image. A previous custom avatar is removed after the new image is committed.

### Remove custom avatar

```json
{ "action": "delete_avatar" }
```

The profile then falls back to the Google account image when available, or the generic Android avatar for email/password users.

## Account deletion

```json
{
  "action": "delete_account",
  "confirm": true,
  "confirmationEmail": "user@example.com"
}
```

The backend requires an exact email confirmation, removes the user's objects from the private profile-avatar, Agent-attachment and Agent-artifact buckets, then deletes the authenticated Supabase Auth user. The database's existing `auth.users on delete cascade` relationships remove the account's relational Agent data and profile row. This action is irreversible. Android must immediately clear the local Supabase session and return to sign-in after success; already-issued access-token JWTs are not guaranteed to become invalid before their expiry.

Sign-out itself remains a client-side Supabase Auth operation. It does not require a backend endpoint.

## DexCalc AI memory and Data Controls

The existing operations remain unchanged and are available through the same endpoint:

- `GET ?mode=settings`: memory consent/pause state and consent copy.
- `GET ?mode=summary`: “What DexCalc knows about you”, memory count, version and update time.
- `GET ?mode=list&q=...`: saved memories.
- `GET ?mode=history&memoryId=...`: memory change history.
- `GET ?mode=export`: memory data export.
- `POST { "action":"set_enabled", "enabled":true, "consentAccepted":true }`: explicitly enable memory.
- `POST { "action":"set_enabled", "enabled":false }`: pause memory without deleting saved items.
- `POST { "action":"save", ... }`, `update`, `delete`, and `delete_all`: existing memory operations.
- `POST { "action":"set_incognito", ... }`: existing per-thread incognito control.

Memory remains off by default and enabling it still requires explicit consent. Profile preferred name is a separate account preference and does not turn AI memory on.

## Error codes

Account operations can return:

- `ACCOUNT_PROFILE_PATCH_INVALID`
- `ACCOUNT_DISPLAY_NAME_INVALID`
- `ACCOUNT_PREFERRED_NAME_INVALID`
- `ACCOUNT_AVATAR_TYPE_NOT_ALLOWED`
- `ACCOUNT_AVATAR_SIZE_INVALID`
- `ACCOUNT_AVATAR_PATH_INVALID`
- `ACCOUNT_AVATAR_NOT_UPLOADED`
- `ACCOUNT_EMAIL_CONFIRMATION_REQUIRED`
- `ACCOUNT_STORAGE_CLEANUP_FAILED`

Validation errors use HTTP 400, missing uploaded avatar objects use HTTP 409, and unexpected storage/database failures use HTTP 500 with a safe user-facing message.

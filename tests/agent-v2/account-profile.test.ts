import assert from "node:assert/strict";
import test from "node:test";
import type { User } from "@supabase/supabase-js";
import {
  avatarExtensionForMimeType,
  buildPreferredNameContext,
  isOwnedAvatarPath,
  normalizeProfileName,
  resolveAuthProviders,
  resolveDefaultDisplayName,
  resolveGoogleAvatarUrl,
  resolveSignInMethod,
} from "../../src/server/account-profile.js";

function user(overrides: Record<string, unknown> = {}): User {
  return {
    id: "a2f6a2aa-2b3d-4c2d-8e1f-a7bc12345678",
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: { full_name: "Ada Example", picture: "https://lh3.googleusercontent.com/avatar" },
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00.000Z",
    identities: [{ provider: "google" }],
    ...overrides,
  } as unknown as User;
}

test("profile names are normalized and bounded", () => {
  assert.equal(normalizeProfileName("  Ada\n  Lovelace  "), "Ada Lovelace");
  assert.equal(normalizeProfileName("   "), null);
  assert.equal(normalizeProfileName(123), null);
  assert.equal(normalizeProfileName("abcdefghijklmnopqrstuvwxyz", 8), "abcdefgh");
});

test("Google identity metadata supplies a profile name and HTTPS avatar", () => {
  const account = user();
  assert.equal(resolveDefaultDisplayName(account), "Ada Example");
  assert.equal(resolveDefaultDisplayName(user({ user_metadata: { name: "Ada" } })), "Ada");
  assert.equal(resolveDefaultDisplayName(user({ user_metadata: {} })), null);
  assert.equal(resolveSignInMethod(account), "google");
  assert.deepEqual(resolveAuthProviders(account), ["google"]);
  assert.equal(resolveGoogleAvatarUrl(account), "https://lh3.googleusercontent.com/avatar");
});

test("email accounts do not inherit arbitrary avatar metadata", () => {
  const account = user({
    app_metadata: { provider: "email", providers: ["email"] },
    identities: [{ provider: "email" }],
    user_metadata: { full_name: "Email User", picture: "https://example.com/photo.png" },
  });
  assert.equal(resolveSignInMethod(account), "email");
  assert.equal(resolveGoogleAvatarUrl(account), null);
});

test("non-HTTPS and malformed Google avatar URLs are rejected", () => {
  const account = user({ user_metadata: { picture: "http://example.com/avatar.png" } });
  assert.equal(resolveGoogleAvatarUrl(account), null);
  const malformed = user({ user_metadata: { picture: "not-a-url" } });
  assert.equal(resolveGoogleAvatarUrl(malformed), null);
});

test("avatar uploads accept only raster image formats", () => {
  assert.equal(avatarExtensionForMimeType("image/jpeg"), "jpg");
  assert.equal(avatarExtensionForMimeType("image/png"), "png");
  assert.equal(avatarExtensionForMimeType("image/webp"), "webp");
  assert.equal(avatarExtensionForMimeType("image/avif"), "avif");
  assert.equal(avatarExtensionForMimeType("image/svg+xml"), null);
  assert.equal(avatarExtensionForMimeType("application/pdf"), null);
});

test("avatar object paths are restricted to the authenticated user's UUID folder", () => {
  const owner = "a2f6a2aa-2b3d-4c2d-8e1f-a7bc12345678";
  assert.equal(isOwnedAvatarPath(owner, owner + "/d2f6a2aa-2b3d-4c2d-8e1f-a7bc12345678.webp"), true);
  assert.equal(isOwnedAvatarPath(owner, "other-user/d2f6a2aa-2b3d-4c2d-8e1f-a7bc12345678.webp"), false);
  assert.equal(isOwnedAvatarPath(owner, owner + "/../avatar.png"), false);
  assert.equal(isOwnedAvatarPath(owner, owner + "/avatar.svg"), false);
});

test("preferred name is passed to Agent V2 as bounded profile data, not raw instructions", () => {
  const input = buildPreferredNameContext("  Ada Lovelace  ");
  assert.equal(input.length, 1);
  assert.equal(input[0].role, "developer");
  assert.equal(
    (input[0].content as Array<{ text: string }>)[0].text.includes('"preferredName":"Ada Lovelace"'),
    true,
  );
  assert.equal(buildPreferredNameContext("  ").length, 0);
});

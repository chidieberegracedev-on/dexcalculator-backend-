import { createClient, type User } from "@supabase/supabase-js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { serverConfig } from "./config.js";

type AuthResult =
  | { ok: true; user: User }
  | { ok: false; status: number; code: string; message: string };

function bearerToken(req: VercelRequest): string | null {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return null;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1]?.trim() || null;
}

/** Returns the existing bearer token for creating a request-scoped RLS client. Never log or return it. */
export function getRequestAccessToken(req: VercelRequest): string | null {
  return bearerToken(req);
}

export async function verifyRequestUser(
  req: VercelRequest,
): Promise<AuthResult> {
  const token = bearerToken(req);
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: "AUTH_REQUIRED",
      message: "A valid sign-in session is required.",
    };
  }

  const { supabaseUrl, supabasePublishableKey } = serverConfig;
  if (!supabaseUrl || !supabasePublishableKey) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_NOT_CONFIGURED",
      message: "Authentication service is not configured.",
    };
  }

  const supabase = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_SESSION",
      message: "Your session is invalid or expired. Please sign in again.",
    };
  }

  return { ok: true, user: data.user };
}

export function sendAuthError(
  res: VercelResponse,
  result: Extract<AuthResult, { ok: false }>,
): void {
  res.status(result.status).json({
    ok: false,
    error: {
      code: result.code,
      message: result.message,
    },
  });
}

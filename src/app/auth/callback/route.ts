import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const DEFAULT_REDIRECT = "/today";

function getSafeNextPath(rawNext: string | null): string {
  if (!rawNext) return DEFAULT_REDIRECT;

  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/")) return DEFAULT_REDIRECT;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return DEFAULT_REDIRECT;
  }
  if (trimmed.includes("\\")) return DEFAULT_REDIRECT;

  // Reject any explicit scheme/protocol (e.g., http:, https:, javascript:, data:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return DEFAULT_REDIRECT;
  }

  try {
    const decoded = decodeURIComponent(trimmed);
    if (
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      decoded.includes("\\") ||
      /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)
    ) {
      return DEFAULT_REDIRECT;
    }

    const parsed = new URL(trimmed, "https://kuttu.internal");
    if (
      parsed.origin !== "https://kuttu.internal" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return DEFAULT_REDIRECT;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_REDIRECT;
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const safeNext = getSafeNextPath(searchParams.get("next"));

  if (oauthError) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  if (code) {
    try {
      const supabase = await createServerSupabaseClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        try {
          await supabase.rpc("ensure_shop_profile");
        } catch {
          // Non-fatal if migration 0005 isn't applied yet
        }
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    } catch {
      return NextResponse.redirect(`${origin}/login?error=auth_failed`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}

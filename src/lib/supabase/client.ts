import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./types";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | null = null;

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof TypeError)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("load failed")
  );
}

export function formatSupabaseError(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (
    /failed to fetch|networkerror|load failed/i.test(raw)
  ) {
    return "Cannot reach server right now. Check your internet connection and try again.";
  }
  return raw || fallback;
}

function buildResilientFetch(supabaseUrl: string): typeof fetch {
  const cleanBase = supabaseUrl.replace(/\/+$/, "");

  return async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      return await fetch(input, init);
    } catch (err) {
      if (
        typeof window === "undefined" ||
        navigator.onLine === false ||
        cleanBase.includes("placeholder.supabase.co") ||
        !isNetworkFetchError(err)
      ) {
        throw err;
      }

      const rawUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;

      if (!rawUrl.startsWith(cleanBase)) {
        throw err;
      }

      const suffix = rawUrl.slice(cleanBase.length);
      const proxyUrl = `${window.location.origin}/api/supabase${
        suffix.startsWith("/") ? suffix : `/${suffix}`
      }`;

      if (input instanceof Request) {
        const cloned = input.clone();
        const body =
          !["GET", "HEAD"].includes(cloned.method.toUpperCase())
            ? await cloned.arrayBuffer()
            : undefined;
        return await fetch(proxyUrl, {
          method: cloned.method,
          headers: cloned.headers,
          body: body && body.byteLength > 0 ? body : undefined,
          credentials: "same-origin",
        });
      }

      return await fetch(proxyUrl, {
        ...init,
        credentials: "same-origin",
      });
    }
  };
}

export function createClient() {
  if (browserClient) return browserClient;

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key";

  browserClient = createBrowserClient<Database>(url, key, {
    global: {
      fetch: buildResilientFetch(url),
    },
  });
  return browserClient;
}

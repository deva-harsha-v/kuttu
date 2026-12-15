/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

function isExternalApiOrProxy(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    if (
      url.hostname.endsWith(".supabase.co") ||
      url.hostname.endsWith(".supabase.in") ||
      url.hostname.endsWith(".cloudinary.com") ||
      url.hostname.endsWith(".sentry.io")
    ) {
      return true;
    }
    if (
      url.origin === self.location.origin &&
      url.pathname.startsWith("/api/")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Never intercept or cache live Supabase, Cloudinary, Sentry, or /api/ traffic in the SW
self.addEventListener("fetch", (event) => {
  if (
    event.request.method !== "GET" ||
    isExternalApiOrProxy(event.request.url)
  ) {
    event.stopImmediatePropagation();
  }
});

// Strip Serwist's catch-all cross-origin NetworkFirst rule to avoid interfering with APIs
const safeRuntimeCache = defaultCache.filter((entry) => {
  if (typeof entry.matcher === "function") {
    try {
      const testCrossOrigin = entry.matcher({
        sameOrigin: false,
        url: new URL("https://example.supabase.co/rest/v1/"),
        request: new Request("https://example.supabase.co/rest/v1/"),
        event: {} as FetchEvent,
      });
      if (testCrossOrigin) return false;
    } catch {
      // keep matcher if probe didn't match its expected shape
    }
  }
  return true;
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: safeRuntimeCache,
});

serwist.addEventListeners();

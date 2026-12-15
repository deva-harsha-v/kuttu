"use client";

import React, { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { createClient } from "@/lib/supabase/client";
import { processOfflineQueue } from "@/lib/offlineQueue";

function OfflineQueueAutoSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = createClient();

    const triggerSync = async () => {
      try {
        if (
          typeof window !== "undefined" &&
          window.location.pathname.startsWith("/login")
        ) {
          return;
        }
        if (!navigator.onLine) return;
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) return;

        // Self-heal missing profile for accounts created prior to 0001_init.sql
        const { data: profile } = await supabase
          .from("profiles")
          .select("shop_id")
          .eq("id", session.user.id)
          .maybeSingle();

        if (!profile?.shop_id) {
          await supabase.rpc("ensure_shop_profile");
        }

        const res = await processOfflineQueue(supabase);
        if (res.syncedOrders.length > 0) {
          await queryClient.invalidateQueries({
            queryKey: ["dashboard_orders"],
          });
          await queryClient.invalidateQueries({ queryKey: ["orders"] });
          await queryClient.invalidateQueries({ queryKey: ["customers"] });
          await queryClient.invalidateQueries({
            queryKey: ["delivery_calendar_load"],
          });
        }
        window.dispatchEvent(new CustomEvent("kuttu:queue-updated"));
      } catch {
        // Never allow background sync checks to trigger unhandled rejections
      }
    };

    void triggerSync();
    window.addEventListener("online", triggerSync);
    return () => {
      window.removeEventListener("online", triggerSync);
    };
  }, [queryClient]);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 1000 * 60 * 60 * 24,
            retry: 1,
            refetchOnWindowFocus: true,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <OfflineQueueAutoSync />
        {children}
      </I18nProvider>
    </QueryClientProvider>
  );
}

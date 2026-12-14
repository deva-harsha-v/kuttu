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
      if (!navigator.onLine) return;
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      const res = await processOfflineQueue(supabase);
      if (res.syncedOrders.length > 0) {
        await queryClient.invalidateQueries({ queryKey: ["dashboard_orders"] });
        await queryClient.invalidateQueries({ queryKey: ["orders"] });
        await queryClient.invalidateQueries({ queryKey: ["customers"] });
        await queryClient.invalidateQueries({
          queryKey: ["delivery_calendar_load"],
        });
      }
      window.dispatchEvent(new CustomEvent("kuttu:queue-updated"));
    };

    triggerSync();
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

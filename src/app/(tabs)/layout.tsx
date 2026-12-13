import React from "react";
import { BottomNav } from "@/components/BottomNav";
import { PinLockGate } from "@/components/PinLockGate";

export default function TabsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PinLockGate>
      <div className="min-h-dvh register-paper pb-24">
        <div className="mx-auto max-w-xl">{children}</div>
        <BottomNav />
      </div>
    </PinLockGate>
  );
}

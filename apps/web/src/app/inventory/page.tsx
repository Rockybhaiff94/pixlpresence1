"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { InventoryWorkspace, InventoryTab } from "@/components/inventory/InventoryWorkspace";

function InventoryPageInner() {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const initialTab: InventoryTab =
    rawTab === "uploads" || rawTab === "presets" || rawTab === "history" || rawTab === "inventory"
      ? rawTab
      : "inventory";
  return <InventoryWorkspace initialTab={initialTab} />;
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<InventoryWorkspace initialTab="inventory" />}>
      <InventoryPageInner />
    </Suspense>
  );
}

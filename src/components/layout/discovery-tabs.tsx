"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs } from "@/components/ui/tabs";

export function DiscoveryTabs({ children }: { children: ReactNode }) {
  const channel = useSearchParams().get("channel");
  return (
    <Tabs value={channel === "knowledge" || channel === "digests" ? channel : "banks"}
      className="home-workspace" onValueChange={(value) => {
        const url = new URL(window.location.href);
        if (value === "banks") url.searchParams.delete("channel");
        else url.searchParams.set("channel", String(value));
        window.history.replaceState(null, "", url);
      }}>
      {children}
    </Tabs>
  );
}

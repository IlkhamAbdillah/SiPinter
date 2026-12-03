"use client";

import { useState } from "react";

import { TabButton } from "@/features/exams/components/ui";
import type { AiSettings } from "../types";
import { AiProviderSettingsPanel } from "./ai-provider-settings";
import { ConnectivityDiagram } from "./connectivity-diagram";

/** Admin developer settings: AI provider configuration and the connectivity test. */
export function SettingsTabs({ ai }: { ai: AiSettings }) {
  const [tab, setTab] = useState<"ai" | "connectivity">("ai");
  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Bagian pengaturan"
        className="flex flex-wrap gap-2"
      >
        <TabButton active={tab === "ai"} onClick={() => setTab("ai")}>
          AI Provider
        </TabButton>
        <TabButton
          active={tab === "connectivity"}
          onClick={() => setTab("connectivity")}
        >
          Konektivitas
        </TabButton>
      </div>
      {/* Both stay mounted so switching tabs keeps unsaved input and test results. */}
      <div hidden={tab !== "ai"}>
        <AiProviderSettingsPanel initial={ai} />
      </div>
      <div hidden={tab !== "connectivity"}>
        <ConnectivityDiagram
          activeProvider={ai.active_provider}
          activeModel={
            ai.providers.find((provider) => provider.is_active)?.model ?? null
          }
        />
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import { Waves } from "lucide-react";
import { IconButton } from "@subboost/ui/components/ui/icon-button";
import { cn } from "@subboost/ui/lib/utils";
import {
  applyTopology,
  DEFAULT_TOPOLOGY,
  getCurrentTopology,
  parseTopology,
  persistTopology,
  readStoredTopology,
  TOPOLOGY_STORAGE_KEY,
  type TopologyPreference,
} from "@subboost/ui/theme/topology";

export function TopologyToggle() {
  const [preference, setPreference] = React.useState<TopologyPreference>(DEFAULT_TOPOLOGY);

  React.useEffect(() => {
    const syncTopology = (next: TopologyPreference) => {
      applyTopology(next);
      setPreference(next);
    };
    syncTopology(readStoredTopology() ?? DEFAULT_TOPOLOGY);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== TOPOLOGY_STORAGE_KEY && event.key !== null) return;
      if (event.storageArea) {
        try {
          if (event.storageArea !== window.localStorage) return;
        } catch {
          return;
        }
      }
      const next =
        event.key === null
          ? DEFAULT_TOPOLOGY
          : (parseTopology(event.newValue) ?? DEFAULT_TOPOLOGY);
      syncTopology(next);
    };

    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const toggle = () => {
    const next: TopologyPreference = getCurrentTopology() === "on" ? "off" : "on";
    applyTopology(next);
    persistTopology(next);
    setPreference(next);
  };

  const enabled = preference === "on";
  const label = enabled ? "关闭拓扑背景" : "开启拓扑背景";

  return (
    <IconButton
      label={label}
      title={label}
      variant="ghost"
      aria-pressed={enabled}
      className={cn("rounded-lg p-2 transition-colors", enabled ? "text-primary-400" : "text-fg-60")}
      onClick={toggle}
    >
      <Waves aria-hidden="true" className="h-5 w-5" />
    </IconButton>
  );
}

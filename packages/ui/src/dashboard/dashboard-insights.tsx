"use client";

import Link from "next/link";
import { Activity, ChevronRight, Waypoints } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@subboost/ui/components/ui/card";
import { ProtocolBadge } from "@subboost/ui/components/ui/protocol-badge";
import { GrowBar } from "@subboost/ui/motion/grow-bar";
import { cn } from "@subboost/ui/lib/utils";
import type { DashboardOverviewModel, SubscriptionHealthStatus } from "./dashboard-summary";

const MAX_VISIBLE_PROTOCOLS = 8;

const HEALTH_DOT_CLASS: Record<SubscriptionHealthStatus, string> = {
  healthy: "bg-emerald-500",
  warning: "bg-amber-500",
  disabled: "bg-red-500",
};

export interface DashboardInsightsProps {
  overview: DashboardOverviewModel;
}

export function DashboardInsights({ overview }: DashboardInsightsProps) {
  if (overview.totalSubscriptions === 0) return null;

  const visibleProtocols = overview.protocolBreakdown.slice(0, MAX_VISIBLE_PROTOCOLS);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Waypoints className="h-4 w-4 text-primary-500" aria-hidden="true" />
              协议分布
            </CardTitle>
            <p className="text-xs text-fg-50">按已保存订阅的节点快照统计</p>
          </div>
          <span className="shrink-0 rounded-full border border-ink/10 bg-ink/5 px-2.5 py-0.5 text-xs font-medium tabular-nums text-fg-60">
            {overview.protocolBreakdown.length} 种
          </span>
        </CardHeader>

        <CardContent>
          {visibleProtocols.length > 0 ? (
            <div className="space-y-3">
              {visibleProtocols.map((item) => (
                <div key={item.protocol} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <ProtocolBadge type={item.protocol} />
                      <span className="tabular-nums text-fg-70">{item.count} 个节点</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-fg-50">{item.percent}%</span>
                  </div>
                  <GrowBar
                    percent={item.percent}
                    tone="ok"
                    ariaLabel={`${item.protocol} 占比`}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-ink/15 bg-ink/5 px-4 py-6 text-center text-xs text-fg-50">
              暂无节点协议统计，刷新或编辑订阅后自动生成
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary-500" aria-hidden="true" />
              订阅健康
            </CardTitle>
            <p className="text-xs text-fg-50">节点数与自动更新状态</p>
          </div>
          <span className="shrink-0 rounded-full border border-ink/10 bg-ink/5 px-2.5 py-0.5 text-xs font-medium tabular-nums text-fg-60">
            {overview.healthyCount}/{overview.totalSubscriptions} 正常
          </span>
        </CardHeader>

        <CardContent>
          <div className="space-y-2 max-h-72 overflow-y-auto custom-scrollbar">
            {overview.healthRows.map((row) => (
              <Link
                key={row.id}
                href={row.editHref}
                className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 bg-ink/5 px-3.5 py-2.5 transition-colors hover:border-card-border-hover"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={cn("h-2 w-2 shrink-0 rounded-full", HEALTH_DOT_CLASS[row.status])}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-fg">{row.name}</p>
                    <p className="truncate text-xs text-fg-50">
                      {row.autoUpdateLabel} · {row.statusLabel}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full border border-ink/10 bg-surface px-2 py-0.5 text-xs tabular-nums text-fg-60">
                    {row.nodeCount} 节点
                  </span>
                  <ChevronRight className="h-4 w-4 text-fg-40" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

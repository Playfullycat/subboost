"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Layers, Plus, RefreshCw } from "lucide-react";
import { Button } from "@subboost/ui/components/ui/button";
import { LoadingButton } from "@subboost/ui/motion/loading-button";
import { SpotlightCard } from "@subboost/ui/motion/spotlight-card";
import { cn } from "@subboost/ui/lib/utils";
import { formatDashboardDate } from "./dashboard-format";
import type { DashboardOverallStatus, DashboardOverviewModel } from "./dashboard-summary";

const HERO_STATUS_META: Record<
  DashboardOverallStatus,
  {
    pillClass: string;
    icon: typeof CheckCircle2;
    label: string;
  }
> = {
  healthy: {
    pillClass: "border-success-note-border bg-success-note-bg text-success-note-fg",
    icon: CheckCircle2,
    label: "运行正常",
  },
  warning: {
    pillClass: "border-warning-note-border bg-warning-note-bg text-warning-note-fg",
    icon: AlertTriangle,
    label: "存在异常",
  },
  empty: {
    pillClass: "border-ink/15 bg-ink/5 text-fg-60",
    icon: Layers,
    label: "尚未创建",
  },
};

export interface DashboardHeroProps {
  overview: DashboardOverviewModel;
  newSubscriptionHref: string;
  extraActions?: React.ReactNode;
  onRefreshAll?: () => void | Promise<void>;
  refreshingAll?: boolean;
}

export function DashboardHero({
  overview,
  newSubscriptionHref,
  extraActions,
  onRefreshAll,
  refreshingAll = false,
}: DashboardHeroProps) {
  const statusMeta = HERO_STATUS_META[overview.overallStatus];
  const StatusIcon = statusMeta.icon;
  const hasSubscriptions = overview.totalSubscriptions > 0;

  return (
    <SpotlightCard
      glowColor={
        overview.overallStatus === "warning" ? "var(--glow-warning)" : "var(--glow-primary)"
      }
      className="mb-6 p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                statusMeta.pillClass
              )}
            >
              <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {statusMeta.label}
            </span>
          </div>

          <h1 className="text-xl font-bold tracking-tight text-fg sm:text-2xl">
            {hasSubscriptions ? `${overview.totalSubscriptions} 条订阅正在供节点` : "我的订阅"}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-50">
            {hasSubscriptions ? (
              <>
                {overview.latestUpdatedAt ? (
                  <span>最近更新 {formatDashboardDate(overview.latestUpdatedAt)}</span>
                ) : null}
                <span>共 {overview.totalNodes} 个节点</span>
                <span>{overview.autoUpdateCount} 条自动更新</span>
              </>
            ) : (
              <span>管理您的聚合订阅链接、自动刷新策略与节点状态</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {extraActions}
          {hasSubscriptions && onRefreshAll ? (
            <LoadingButton
              type="button"
              variant="outline"
              loading={refreshingAll}
              loadingLabel="刷新中..."
              onClick={onRefreshAll}
              className="gap-2"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              全部刷新
            </LoadingButton>
          ) : null}
          <Button asChild className="gap-2">
            <Link href={newSubscriptionHref}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              新建订阅
            </Link>
          </Button>
        </div>
      </div>
    </SpotlightCard>
  );
}

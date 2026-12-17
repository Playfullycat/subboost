"use client";

import { Database, FileCode, Link2, Server } from "lucide-react";
import { SpotlightCard } from "@subboost/ui/motion/spotlight-card";
import type { DashboardOverviewModel } from "./dashboard-summary";

type DashboardStatsUser = {
  isAdmin?: boolean;
  templateCount: number;
  quota: {
    maxSubscriptions: number;
    maxNodesPerSubscription: number;
    maxCustomTemplates: number;
    maxImportSourcesPerType: number;
  };
};

export function DashboardStatsCards({
  subscriptionCount,
  user,
  overview,
}: {
  subscriptionCount: number;
  user: DashboardStatsUser;
  overview?: DashboardOverviewModel;
}) {
  const liveNodeCount = overview && overview.totalNodes > 0 ? overview.totalNodes : null;
  const isUnlimitedImportSources =
    user.isAdmin === true || user.quota.maxImportSourcesPerType >= 9999;
  const attentionCount = overview ? overview.warningCount + overview.disabledCount : 0;
  const subscriptionCaption = overview
    ? `共 ${overview.totalSources} 个导入源 · ${overview.autoUpdateCount} 条自动更新`
    : "已创建订阅配置";
  const sourceQuotaCaption = overview
    ? attentionCount > 0
      ? `${attentionCount} 条订阅需要关注`
      : "全部订阅运行正常"
    : "单订阅导入源上限";

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <SpotlightCard className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-fg-60">订阅配额</p>
          <FileCode className="h-4 w-4 text-primary-500 shrink-0" aria-hidden="true" />
        </div>
        <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-fg">
          {subscriptionCount}
          <span className="text-sm font-normal text-fg-50">/{user.quota.maxSubscriptions}</span>
        </p>
        <p className="mt-1.5 text-xs text-fg-50">{subscriptionCaption}</p>
      </SpotlightCard>

      <SpotlightCard className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-fg-60">
            {liveNodeCount !== null ? "可用节点" : "节点上限配额"}
          </p>
          <Server className="h-4 w-4 text-purple-500 shrink-0" aria-hidden="true" />
        </div>
        <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-fg">
          {liveNodeCount !== null ? (
            liveNodeCount
          ) : (
            <>
              {user.quota.maxNodesPerSubscription}
              <span className="text-sm font-normal text-fg-50">/订阅</span>
            </>
          )}
        </p>
        <p className="mt-1.5 text-xs text-fg-50">
          {liveNodeCount !== null
            ? `节点上限配额 ${user.quota.maxNodesPerSubscription}/订阅`
            : "单订阅最大节点数"}
        </p>
      </SpotlightCard>

      <SpotlightCard className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-fg-60">模板配额</p>
          <Database className="h-4 w-4 text-green-500 shrink-0" aria-hidden="true" />
        </div>
        <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-fg">
          {user.templateCount}
          <span className="text-sm font-normal text-fg-50">/{user.quota.maxCustomTemplates}</span>
        </p>
        <p className="mt-1.5 text-xs text-fg-50">已保存自定义模板</p>
      </SpotlightCard>

      <SpotlightCard className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-fg-60">导入源配额</p>
          <Link2 className="h-4 w-4 text-blue-500 shrink-0" aria-hidden="true" />
        </div>
        <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-fg">
          {isUnlimitedImportSources ? (
            "不限"
          ) : (
            <>
              {user.quota.maxImportSourcesPerType}
              <span className="text-sm font-normal text-fg-50">/每种</span>
            </>
          )}
        </p>
        <p className="mt-1.5 text-xs text-fg-50">{sourceQuotaCaption}</p>
      </SpotlightCard>
    </div>
  );
}

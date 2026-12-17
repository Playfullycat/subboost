import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("lucide-react", () => ({
  Database: () => React.createElement("span", null, "database-icon"),
  FileCode: () => React.createElement("span", null, "file-code-icon"),
  Link2: () => React.createElement("span", null, "link-icon"),
  Server: () => React.createElement("span", null, "server-icon"),
}));

import { DashboardStatsCards } from "./dashboard-stats-cards";
import type { DashboardOverviewModel } from "./dashboard-summary";

const baseQuota = {
  maxSubscriptions: 5,
  maxNodesPerSubscription: 120,
  maxCustomTemplates: 4,
  maxImportSourcesPerType: 2,
};

function makeOverview(overrides: Partial<DashboardOverviewModel> = {}): DashboardOverviewModel {
  return {
    totalSubscriptions: 2,
    totalNodes: 36,
    totalSources: 4,
    healthyCount: 2,
    warningCount: 0,
    disabledCount: 0,
    autoUpdateCount: 1,
    latestUpdatedAt: "2026-06-02T09:00:00.000Z",
    overallStatus: "healthy",
    protocolBreakdown: [],
    healthRows: [],
    ...overrides,
  };
}

describe("DashboardStatsCards", () => {
  it("renders quota values and default captions without overview", () => {
    const html = renderToStaticMarkup(
      React.createElement(DashboardStatsCards, {
        subscriptionCount: 2,
        user: {
          isAdmin: false,
          templateCount: 3,
          quota: baseQuota,
        },
      })
    );

    expect(html).toContain("group/spotlight");
    expect(html).toContain("订阅配额");
    expect(html).toContain("2");
    expect(html).toContain("/5");
    expect(html).toContain("已创建订阅配置");
    expect(html).toContain("节点上限配额");
    expect(html).toContain("120");
    expect(html).toContain("/订阅");
    expect(html).toContain("单订阅最大节点数");
    expect(html).toContain("模板配额");
    expect(html).toContain("3");
    expect(html).toContain("/4");
    expect(html).toContain("已保存自定义模板");
    expect(html).toContain("导入源配额");
    expect(html).toContain("/每种");
    expect(html).toContain("单订阅导入源上限");
  });

  it("renders live node counts, source totals, and health attention captions when overview is provided", () => {
    const healthyHtml = renderToStaticMarkup(
      React.createElement(DashboardStatsCards, {
        subscriptionCount: 2,
        user: {
          isAdmin: false,
          templateCount: 1,
          quota: baseQuota,
        },
        overview: makeOverview(),
      })
    );

    expect(healthyHtml).toContain("共 4 个导入源 · 1 条自动更新");
    expect(healthyHtml).toContain("可用节点");
    expect(healthyHtml).toContain("36");
    expect(healthyHtml).toContain("节点上限配额 120/订阅");
    expect(healthyHtml).toContain("全部订阅运行正常");

    const warningHtml = renderToStaticMarkup(
      React.createElement(DashboardStatsCards, {
        subscriptionCount: 2,
        user: {
          isAdmin: false,
          templateCount: 1,
          quota: baseQuota,
        },
        overview: makeOverview({
          totalNodes: 0,
          healthyCount: 0,
          warningCount: 1,
          disabledCount: 1,
          overallStatus: "warning",
        }),
      })
    );

    expect(warningHtml).toContain("节点上限配额");
    expect(warningHtml).toContain("单订阅最大节点数");
    expect(warningHtml).toContain("2 条订阅需要关注");
  });

  it("renders unlimited import-source quota for admins or very high quotas", () => {
    const adminHtml = renderToStaticMarkup(
      React.createElement(DashboardStatsCards, {
        subscriptionCount: 1,
        user: {
          isAdmin: true,
          templateCount: 0,
          quota: baseQuota,
        },
      })
    );
    const highQuotaHtml = renderToStaticMarkup(
      React.createElement(DashboardStatsCards, {
        subscriptionCount: 1,
        user: {
          isAdmin: false,
          templateCount: 0,
          quota: {
            ...baseQuota,
            maxImportSourcesPerType: 9999,
          },
        },
      })
    );

    expect(adminHtml).toContain("不限");
    expect(adminHtml).not.toContain("/每种");
    expect(highQuotaHtml).toContain("不限");
    expect(highQuotaHtml).not.toContain("/每种");
  });
});

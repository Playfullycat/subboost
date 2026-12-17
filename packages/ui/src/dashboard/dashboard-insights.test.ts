import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captures = vi.hoisted(() => ({
  bars: [] as Array<{ percent: number; tone?: string; ariaLabel?: string }>,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: any) =>
    React.createElement("a", { href, className }, children),
}));
vi.mock("lucide-react", () => ({
  Activity: () => React.createElement("span", null, "activity-icon"),
  ChevronRight: () => React.createElement("span", null, "chevron-icon"),
  Waypoints: () => React.createElement("span", null, "waypoints-icon"),
}));
vi.mock("@subboost/ui/motion/grow-bar", () => ({
  GrowBar: (props: any) => {
    captures.bars.push({
      percent: props.percent,
      tone: props.tone,
      ariaLabel: props.ariaLabel,
    });
    return React.createElement("div", {
      role: "progressbar",
      "aria-valuenow": props.percent,
      "aria-label": props.ariaLabel,
    });
  },
}));

import { DashboardInsights } from "./dashboard-insights";
import type { DashboardOverviewModel } from "./dashboard-summary";

function makeOverview(overrides: Partial<DashboardOverviewModel> = {}): DashboardOverviewModel {
  return {
    totalSubscriptions: 3,
    totalNodes: 40,
    totalSources: 5,
    healthyCount: 1,
    warningCount: 1,
    disabledCount: 1,
    autoUpdateCount: 2,
    latestUpdatedAt: "2026-06-02T09:00:00.000Z",
    overallStatus: "warning",
    protocolBreakdown: [
      { protocol: "vless", count: 16, percent: 40 },
      { protocol: "ss", count: 8, percent: 20 },
      { protocol: "trojan", count: 6, percent: 15 },
      { protocol: "vmess", count: 4, percent: 10 },
      { protocol: "hysteria2", count: 2, percent: 5 },
      { protocol: "tuic", count: 1, percent: 3 },
      { protocol: "anytls", count: 1, percent: 3 },
      { protocol: "http", count: 1, percent: 2 },
      { protocol: "ssh", count: 1, percent: 2 },
    ],
    healthRows: [
      {
        id: "sub-1",
        name: "Primary",
        nodeCount: 24,
        sourceCount: 2,
        status: "healthy",
        statusLabel: "运行正常",
        autoUpdateLabel: "每 1 天",
        lastUpdatedAt: "2026-06-02T09:00:00.000Z",
        editHref: "/?editSubscriptionId=sub-1",
      },
      {
        id: "sub-2",
        name: "Warning Sub",
        nodeCount: 10,
        sourceCount: 2,
        status: "warning",
        statusLabel: "刷新存在异常",
        autoUpdateLabel: "每 6 小时",
        lastUpdatedAt: "2026-06-01T09:00:00.000Z",
        editHref: "/?editSubscriptionId=sub-2",
      },
      {
        id: "sub-3",
        name: "Disabled Sub",
        nodeCount: 6,
        sourceCount: 1,
        status: "disabled",
        statusLabel: "自动更新已停用",
        autoUpdateLabel: "手动刷新",
        lastUpdatedAt: null,
        editHref: "/?editSubscriptionId=sub-3",
      },
    ],
    ...overrides,
  };
}

describe("DashboardInsights", () => {
  beforeEach(() => {
    captures.bars = [];
  });

  it("renders nothing when there are no subscriptions", () => {
    const html = renderToStaticMarkup(
      React.createElement(DashboardInsights, {
        overview: makeOverview({
          totalSubscriptions: 0,
          protocolBreakdown: [],
          healthRows: [],
        }),
      })
    );
    expect(html).toBe("");
  });

  it("renders top 8 protocols with GrowBar and subscription health rows with status indicators", () => {
    const html = renderToStaticMarkup(
      React.createElement(DashboardInsights, { overview: makeOverview() })
    );

    expect(html).toContain("协议分布");
    expect(html).toContain("9 种");
    expect(html).toContain("vless");
    expect(html).toContain("16 个节点");
    expect(html).toContain("40%");
    expect(captures.bars).toHaveLength(8);
    expect(captures.bars[0]).toEqual({ percent: 40, tone: "ok", ariaLabel: "vless 占比" });
    expect(html).not.toContain(">ssh<");

    expect(html).toContain("订阅健康");
    expect(html).toContain("1/3 正常");
    expect(html).toContain("Primary");
    expect(html).toContain("每 1 天 · 运行正常");
    expect(html).toContain("24 节点");
    expect(html).toContain('href="/?editSubscriptionId=sub-1"');
    expect(html).toContain("bg-emerald-500");
    expect(html).toContain("bg-amber-500");
    expect(html).toContain("bg-red-500");
    expect(html).toContain("手动刷新 · 自动更新已停用");
  });

  it("renders fallback hint when protocol breakdown is empty", () => {
    const html = renderToStaticMarkup(
      React.createElement(DashboardInsights, {
        overview: makeOverview({
          totalSubscriptions: 1,
          healthyCount: 1,
          warningCount: 0,
          disabledCount: 0,
          protocolBreakdown: [],
          healthRows: [makeOverview().healthRows[0]],
        }),
      })
    );

    expect(html).toContain("0 种");
    expect(html).toContain("暂无节点协议统计，刷新或编辑订阅后自动生成");
    expect(captures.bars).toHaveLength(0);
    expect(html).toContain("1/1 正常");
  });
});

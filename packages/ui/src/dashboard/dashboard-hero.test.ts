import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captures = vi.hoisted(() => ({
  spotlightProps: null as Record<string, any> | null,
  loadingButtonProps: null as Record<string, any> | null,
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href }, children),
}));
vi.mock("lucide-react", () => ({
  AlertTriangle: () => React.createElement("span", null, "alert-icon"),
  CheckCircle2: () => React.createElement("span", null, "check-icon"),
  Layers: () => React.createElement("span", null, "layers-icon"),
  Plus: () => React.createElement("span", null, "plus-icon"),
  RefreshCw: () => React.createElement("span", null, "refresh-icon"),
}));
vi.mock("@subboost/ui/motion/spotlight-card", () => ({
  SpotlightCard: ({ children, ...props }: any) => {
    captures.spotlightProps = props;
    return React.createElement("div", { "data-glow": props.glowColor }, children);
  },
}));
vi.mock("@subboost/ui/motion/loading-button", () => ({
  LoadingButton: ({ children, loading, loadingLabel, ...props }: any) => {
    captures.loadingButtonProps = { loading, loadingLabel, ...props };
    return React.createElement(
      "button",
      { disabled: Boolean(loading) },
      loading && loadingLabel ? loadingLabel : children
    );
  },
}));
vi.mock("./dashboard-format", () => ({
  formatDashboardDate: (value: string | null) => (value ? `formatted:${value}` : "从未"),
}));

import { DashboardHero } from "./dashboard-hero";
import type { DashboardOverviewModel } from "./dashboard-summary";

function makeOverview(overrides: Partial<DashboardOverviewModel> = {}): DashboardOverviewModel {
  return {
    totalSubscriptions: 2,
    totalNodes: 18,
    totalSources: 3,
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

describe("DashboardHero", () => {
  beforeEach(() => {
    captures.spotlightProps = null;
    captures.loadingButtonProps = null;
  });

  it("renders healthy hero summary, batch refresh action, and extra actions", () => {
    const onRefreshAll = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(DashboardHero, {
        overview: makeOverview(),
        newSubscriptionHref: "/?newSubscription=1",
        extraActions: React.createElement("span", null, "extra-slot"),
        onRefreshAll,
      })
    );

    expect(captures.spotlightProps?.glowColor).toBe("var(--glow-primary)");
    expect(html).toContain("运行正常");
    expect(html).toContain("2 条订阅正在供节点");
    expect(html).toContain("最近更新 formatted:2026-06-02T09:00:00.000Z");
    expect(html).toContain("共 18 个节点");
    expect(html).toContain("1 条自动更新");
    expect(html).toContain("extra-slot");
    expect(html).toContain("全部刷新");
    expect(html).toContain("新建订阅");
    expect(html).toContain('href="/?newSubscription=1"');

    captures.loadingButtonProps?.onClick();
    expect(onRefreshAll).toHaveBeenCalledTimes(1);
  });

  it("renders warning glow, loading state, and omits latest update when timestamp is null", () => {
    const html = renderToStaticMarkup(
      React.createElement(DashboardHero, {
        overview: makeOverview({
          overallStatus: "warning",
          warningCount: 1,
          healthyCount: 1,
          latestUpdatedAt: null,
        }),
        newSubscriptionHref: "/new",
        onRefreshAll: vi.fn(),
        refreshingAll: true,
      })
    );

    expect(captures.spotlightProps?.glowColor).toBe("var(--glow-warning)");
    expect(html).toContain("存在异常");
    expect(html).not.toContain("最近更新");
    expect(html).toContain("刷新中...");
    expect(captures.loadingButtonProps?.loading).toBe(true);
  });

  it("renders empty state without batch refresh button when there are no subscriptions", () => {
    const html = renderToStaticMarkup(
      React.createElement(DashboardHero, {
        overview: makeOverview({
          totalSubscriptions: 0,
          totalNodes: 0,
          totalSources: 0,
          healthyCount: 0,
          autoUpdateCount: 0,
          latestUpdatedAt: null,
          overallStatus: "empty",
        }),
        newSubscriptionHref: "/new",
        onRefreshAll: vi.fn(),
      })
    );

    expect(captures.spotlightProps?.glowColor).toBe("var(--glow-primary)");
    expect(html).toContain("尚未创建");
    expect(html).toContain("我的订阅");
    expect(html).toContain("管理您的聚合订阅链接、自动刷新策略与节点状态");
    expect(html).not.toContain("全部刷新");
    expect(captures.loadingButtonProps).toBeNull();
  });
});

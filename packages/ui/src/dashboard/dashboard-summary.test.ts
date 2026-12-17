import { describe, expect, it } from "vitest";
import { buildDashboardOverview, classifySubscriptionHealth } from "./dashboard-summary";
import type { Subscription } from "./dashboard-types";

function makeSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: "sub-1",
    name: "Main",
    token: "token-1",
    subscriptionUrl: "https://subboost.example/s/token-1",
    isPrimary: true,
    autoUpdateInterval: 3600,
    smartNodeMatchingEnabled: true,
    lastUpdatedAt: "2026-06-01T10:00:00.000Z",
    lastAccessedAt: null,
    createdAt: "2026-06-01T00:00:00.000Z",
    autoUpdateState: {
      externalFailureCount: 0,
      failureSourceState: null,
      lastFailedAt: null,
      lastAttemptedAt: null,
      nodeQuotaFailureCount: 0,
      lastNodeQuotaExceededAt: null,
      lastNodeQuotaActual: null,
      lastNodeQuotaLimit: null,
      disabledAt: null,
      disabledReason: null,
      disabledPreviousInterval: null,
    },
    ...overrides,
  };
}

describe("classifySubscriptionHealth", () => {
  it("classifies disabled, external failure, quota failure, and healthy states", () => {
    const healthy = makeSubscription();
    expect(classifySubscriptionHealth(healthy)).toEqual({
      status: "healthy",
      label: "运行正常",
    });

    const externalFailure = makeSubscription({
      autoUpdateState: { ...healthy.autoUpdateState, externalFailureCount: 1 },
    });
    expect(classifySubscriptionHealth(externalFailure)).toEqual({
      status: "warning",
      label: "刷新存在异常",
    });

    const quotaFailure = makeSubscription({
      autoUpdateState: { ...healthy.autoUpdateState, nodeQuotaFailureCount: 2 },
    });
    expect(classifySubscriptionHealth(quotaFailure)).toEqual({
      status: "warning",
      label: "刷新存在异常",
    });

    const disabled = makeSubscription({
      autoUpdateState: {
        ...healthy.autoUpdateState,
        externalFailureCount: 3,
        disabledAt: "2026-06-01T12:00:00.000Z",
        disabledReason: "fetch_failed",
      },
    });
    expect(classifySubscriptionHealth(disabled)).toEqual({
      status: "disabled",
      label: "自动更新已停用",
    });
  });
});

describe("buildDashboardOverview", () => {
  it("returns empty overview when there are no subscriptions", () => {
    expect(buildDashboardOverview([], (sub) => `/edit/${sub.id}`)).toEqual({
      totalSubscriptions: 0,
      totalNodes: 0,
      totalSources: 0,
      healthyCount: 0,
      warningCount: 0,
      disabledCount: 0,
      autoUpdateCount: 0,
      latestUpdatedAt: null,
      overallStatus: "empty",
      protocolBreakdown: [],
      healthRows: [],
    });
  });

  it("aggregates totals, health rows, latest valid timestamp, and sorted protocol percentages", () => {
    const base = makeSubscription();
    const subA = makeSubscription({
      id: "sub-a",
      name: "Healthy A",
      nodeCount: 6,
      sourceCount: 2,
      autoUpdateInterval: 86400,
      lastUpdatedAt: "2026-06-01T08:00:00.000Z",
      protocolCounts: { VLESS: 4, ss: 2, "  ": 5, ignored: 0, negative: -3 },
    });
    const subB = makeSubscription({
      id: "sub-b",
      name: "Warning B",
      nodeCount: 4,
      sourceCount: 1,
      autoUpdateInterval: null,
      lastUpdatedAt: "2026-06-02T09:30:00.000Z",
      protocolCounts: { vless: 2, trojan: 2 },
      autoUpdateState: { ...base.autoUpdateState, externalFailureCount: 1 },
    });
    const subC = makeSubscription({
      id: "sub-c",
      name: "Disabled C",
      nodeCount: undefined,
      sourceCount: undefined,
      autoUpdateInterval: null,
      lastUpdatedAt: "not-a-timestamp",
      autoUpdateState: { ...base.autoUpdateState, disabledAt: "2026-06-02T10:00:00.000Z" },
    });

    const overview = buildDashboardOverview([subA, subB, subC], (sub) => `/edit/${sub.id}`);

    expect(overview).toEqual({
      totalSubscriptions: 3,
      totalNodes: 10,
      totalSources: 3,
      healthyCount: 1,
      warningCount: 1,
      disabledCount: 1,
      autoUpdateCount: 1,
      latestUpdatedAt: "2026-06-02T09:30:00.000Z",
      overallStatus: "warning",
      protocolBreakdown: [
        { protocol: "vless", count: 6, percent: 60 },
        { protocol: "ss", count: 2, percent: 20 },
        { protocol: "trojan", count: 2, percent: 20 },
      ],
      healthRows: [
        {
          id: "sub-a",
          name: "Healthy A",
          nodeCount: 6,
          sourceCount: 2,
          status: "healthy",
          statusLabel: "运行正常",
          autoUpdateLabel: "每 1 天",
          lastUpdatedAt: "2026-06-01T08:00:00.000Z",
          editHref: "/edit/sub-a",
        },
        {
          id: "sub-b",
          name: "Warning B",
          nodeCount: 4,
          sourceCount: 1,
          status: "warning",
          statusLabel: "刷新存在异常",
          autoUpdateLabel: "手动刷新",
          lastUpdatedAt: "2026-06-02T09:30:00.000Z",
          editHref: "/edit/sub-b",
        },
        {
          id: "sub-c",
          name: "Disabled C",
          nodeCount: 0,
          sourceCount: 0,
          status: "disabled",
          statusLabel: "自动更新已停用",
          autoUpdateLabel: "手动刷新",
          lastUpdatedAt: "not-a-timestamp",
          editHref: "/edit/sub-c",
        },
      ],
    });
  });

  it("reports healthy overall status and keeps null latestUpdatedAt when all subscriptions are healthy without timestamps", () => {
    const sub = makeSubscription({
      id: "sub-clean",
      nodeCount: 3,
      sourceCount: 1,
      lastUpdatedAt: null,
      protocolCounts: { hysteria2: 3 },
    });

    const overview = buildDashboardOverview([sub], (item) => `/?editSubscriptionId=${item.id}`);
    expect(overview.overallStatus).toBe("healthy");
    expect(overview.latestUpdatedAt).toBeNull();
    expect(overview.protocolBreakdown).toEqual([{ protocol: "hysteria2", count: 3, percent: 100 }]);
  });

  it("reports warning overall status when only disabled subscriptions exist", () => {
    const base = makeSubscription();
    const disabledOnly = makeSubscription({
      id: "sub-disabled",
      autoUpdateState: { ...base.autoUpdateState, disabledAt: "2026-06-02T10:00:00.000Z" },
    });

    const overview = buildDashboardOverview([disabledOnly], (item) => `/edit/${item.id}`);
    expect(overview.overallStatus).toBe("warning");
    expect(overview.disabledCount).toBe(1);
    expect(overview.warningCount).toBe(0);
  });
});

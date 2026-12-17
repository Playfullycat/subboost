import { formatIntervalLabel } from "./dashboard-format";
import type { Subscription } from "./dashboard-types";

export type SubscriptionHealthStatus = "healthy" | "warning" | "disabled";
export type DashboardOverallStatus = "empty" | "healthy" | "warning";

export interface DashboardProtocolItem {
  protocol: string;
  count: number;
  percent: number;
}

export interface DashboardHealthRow {
  id: string;
  name: string;
  nodeCount: number;
  sourceCount: number;
  status: SubscriptionHealthStatus;
  statusLabel: string;
  autoUpdateLabel: string;
  lastUpdatedAt: string | null;
  editHref: string;
}

export interface DashboardOverviewModel {
  totalSubscriptions: number;
  totalNodes: number;
  totalSources: number;
  healthyCount: number;
  warningCount: number;
  disabledCount: number;
  autoUpdateCount: number;
  latestUpdatedAt: string | null;
  overallStatus: DashboardOverallStatus;
  protocolBreakdown: DashboardProtocolItem[];
  healthRows: DashboardHealthRow[];
}

function normalizeCount(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function parseTimestamp(value: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function classifySubscriptionHealth(sub: Subscription): {
  status: SubscriptionHealthStatus;
  label: string;
} {
  if (sub.autoUpdateState.disabledAt) {
    return { status: "disabled", label: "自动更新已停用" };
  }
  if (
    sub.autoUpdateState.externalFailureCount > 0 ||
    sub.autoUpdateState.nodeQuotaFailureCount > 0
  ) {
    return { status: "warning", label: "刷新存在异常" };
  }
  return { status: "healthy", label: "运行正常" };
}

export function buildDashboardOverview(
  subscriptions: readonly Subscription[],
  getEditHref: (sub: Subscription) => string
): DashboardOverviewModel {
  let totalNodes = 0;
  let totalSources = 0;
  let healthyCount = 0;
  let warningCount = 0;
  let disabledCount = 0;
  let autoUpdateCount = 0;
  let latestUpdatedMs: number | null = null;
  let latestUpdatedAt: string | null = null;
  let totalProtocolNodes = 0;

  const protocolTotals = new Map<string, number>();
  const healthRows: DashboardHealthRow[] = [];

  for (const sub of subscriptions) {
    const nodeCount = normalizeCount(sub.nodeCount);
    const sourceCount = normalizeCount(sub.sourceCount);
    totalNodes += nodeCount;
    totalSources += sourceCount;

    const health = classifySubscriptionHealth(sub);
    if (health.status === "healthy") {
      healthyCount += 1;
    } else if (health.status === "warning") {
      warningCount += 1;
    } else {
      disabledCount += 1;
    }

    if (sub.autoUpdateInterval) {
      autoUpdateCount += 1;
    }

    const updatedMs = parseTimestamp(sub.lastUpdatedAt);
    if (updatedMs !== null && (latestUpdatedMs === null || updatedMs > latestUpdatedMs)) {
      latestUpdatedMs = updatedMs;
      latestUpdatedAt = sub.lastUpdatedAt;
    }

    if (sub.protocolCounts) {
      for (const [rawProtocol, rawCount] of Object.entries(sub.protocolCounts)) {
        const protocol = rawProtocol.trim().toLowerCase();
        const count = normalizeCount(rawCount);
        if (!protocol || count <= 0) continue;
        protocolTotals.set(protocol, (protocolTotals.get(protocol) ?? 0) + count);
        totalProtocolNodes += count;
      }
    }

    healthRows.push({
      id: sub.id,
      name: sub.name,
      nodeCount,
      sourceCount,
      status: health.status,
      statusLabel: health.label,
      autoUpdateLabel: sub.autoUpdateInterval
        ? `每 ${formatIntervalLabel(sub.autoUpdateInterval)}`
        : "手动刷新",
      lastUpdatedAt: sub.lastUpdatedAt,
      editHref: getEditHref(sub),
    });
  }

  const protocolBreakdown: DashboardProtocolItem[] = Array.from(protocolTotals.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([protocol, count]) => ({
      protocol,
      count,
      percent: Math.round((count / totalProtocolNodes) * 100),
    }));

  const overallStatus: DashboardOverallStatus =
    subscriptions.length === 0
      ? "empty"
      : warningCount > 0 || disabledCount > 0
        ? "warning"
        : "healthy";

  return {
    totalSubscriptions: subscriptions.length,
    totalNodes,
    totalSources,
    healthyCount,
    warningCount,
    disabledCount,
    autoUpdateCount,
    latestUpdatedAt,
    overallStatus,
    protocolBreakdown,
    healthRows,
  };
}

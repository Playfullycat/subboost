import { generateClashYaml } from "@subboost/core/generator";
import { PROXY_GROUP_MODULES } from "@subboost/core/generator/proxy-groups";
import { resolveProxyGroupModuleName } from "@subboost/core/proxy-group-name";
import { normalizeRuleModelFromConfig } from "@subboost/core/rules/rule-model";
import {
  buildGenerateOptionsFromConfig,
  getEffectiveTestOptions,
} from "@subboost/core/subscription/config-utils";
import { buildProxyProvidersFromConfig } from "@subboost/core/subscription/proxy-providers";
import {
  normalizeNodeNameFilterConfig,
  resolveNodeNameFilter,
} from "@subboost/core/subscription/node-name-filter";
import { reconcileNodeNameReferences } from "@subboost/core/subscription/node-name-references";
import {
  isSourceBoundProxyGroup,
  syncSourceProxyGroups,
} from "@subboost/core/subscription/source-proxy-group";
import type { ParsedNode } from "@subboost/core/types/node";
import type { SubscriptionResponseInfo } from "@subboost/core/subscription/subscription-response-info";
import type { RefreshNodeSnapshotResult } from "./refresh-node-snapshot";

export type RefreshCacheFailureReason =
  | "all_sources_failed"
  | "empty_result"
  | "node_quota_exceeded";

export type RefreshCacheEntry = {
  nodes: ParsedNode[];
  subscriptionInfo: SubscriptionResponseInfo;
  generatedYaml: string;
};

export type PreparedRefreshCacheResult =
  | {
      ok: true;
      cacheEntry: RefreshCacheEntry;
      refreshedConfig: Record<string, unknown>;
      generatedYaml: string;
      nodeCount: number;
      proxyProviders?: Record<string, unknown>;
    }
  | {
      ok: false;
      reason: RefreshCacheFailureReason;
      proxyProviders?: Record<string, unknown>;
      nodeCount: number;
      maxNodesPerSubscription?: number;
    };

export function prepareRefreshCacheResult(params: {
  config: Record<string, unknown>;
  snapshot: RefreshNodeSnapshotResult;
  maxNodesPerSubscription: number;
  proxyProviders?: Record<string, unknown>;
}): PreparedRefreshCacheResult {
  const { testUrl, testInterval } = getEffectiveTestOptions(params.config);
  const proxyProviders =
    params.proxyProviders ??
    buildProxyProvidersFromConfig(params.config, {
      testUrl,
      testInterval,
    });
  const hasProxyProviders = Boolean(
    proxyProviders && Object.keys(proxyProviders).length > 0
  );
  const common = {
    proxyProviders,
    nodeCount: params.snapshot.nodes.length,
  };
  const nodeNameFilterResult = resolveNodeNameFilter(
    params.snapshot.nodes,
    params.config.nodeNameFilter
  );

  if (params.snapshot.refreshableSourceCount > 0 && params.snapshot.refreshedSourceCount === 0) {
    return {
      ok: false,
      reason: "all_sources_failed",
      ...common,
    };
  }

  if (params.snapshot.nodes.length > params.maxNodesPerSubscription) {
    return {
      ok: false,
      reason: "node_quota_exceeded",
      maxNodesPerSubscription: params.maxNodesPerSubscription,
      ...common,
    };
  }

  if (nodeNameFilterResult.effectiveCount === 0 && !hasProxyProviders) {
    return {
      ok: false,
      reason: "empty_result",
      ...common,
    };
  }

  const reconciledConfig: Record<string, unknown> = reconcileNodeNameReferences(
    {
      ...params.config,
      sources: params.snapshot.savedSources,
    },
    {
      nodes: params.snapshot.nodes,
      renameMap: params.snapshot.renameMap,
    }
  );

  const ruleModel = normalizeRuleModelFromConfig(reconciledConfig);
  const shouldSyncSourceGroups =
    params.snapshot.savedSources.some(
      (source) => source.standaloneGroup === true || source.regionGroups === true
    ) || ruleModel.customProxyGroups.some(isSourceBoundProxyGroup);

  const refreshedConfig = shouldSyncSourceGroups
    ? (() => {
        const rawOverrides =
          reconciledConfig.proxyGroupNameOverrides &&
          typeof reconciledConfig.proxyGroupNameOverrides === "object"
            ? (reconciledConfig.proxyGroupNameOverrides as Record<string, unknown>)
            : {};
        const dialerNames = (Array.isArray(reconciledConfig.dialerProxyGroups)
          ? reconciledConfig.dialerProxyGroups
          : []
        )
          .map((group) =>
            group && typeof group === "object" && typeof (group as { name?: unknown }).name === "string"
              ? (group as { name: string }).name.trim()
              : ""
          )
          .filter(Boolean);
        const synced = syncSourceProxyGroups({
          sources: params.snapshot.savedSources,
          customProxyGroups: ruleModel.customProxyGroups,
          reservedGroupNames: [
            ...PROXY_GROUP_MODULES.map((module) =>
              resolveProxyGroupModuleName(
                module,
                typeof rawOverrides[module.id] === "string" ? (rawOverrides[module.id] as string) : undefined
              )
            ),
            ...dialerNames,
          ],
          nodes: resolveNodeNameFilter(
            params.snapshot.nodes,
            normalizeNodeNameFilterConfig(reconciledConfig.nodeNameFilter)
          ).effectiveNodes,
        });
        return {
          ...reconciledConfig,
          customProxyGroups: synced.customProxyGroups,
        };
      })()
    : reconciledConfig;

  const generatedYaml = generateClashYaml(
    buildGenerateOptionsFromConfig(refreshedConfig, {
      nodes: params.snapshot.nodes,
      proxyProviders,
    })
  );

  return {
    ok: true,
    ...common,
    refreshedConfig,
    generatedYaml,
    cacheEntry: {
      nodes: params.snapshot.nodes,
      subscriptionInfo: params.snapshot.subscriptionInfo,
      generatedYaml,
    },
  };
}

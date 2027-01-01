import { PROXY_GROUP_MODULES } from "@subboost/core/generator/proxy-groups";
import { resolveProxyGroupModuleName } from "@subboost/core/proxy-group-name";
import { getValidDialerRelayGroupNames } from "@subboost/core/subscription/dialer-relay-group-names";
import {
  normalizeNodeNameFilterConfig,
  resolveNodeNameFilter,
  type NodeNameFilterConfig,
} from "@subboost/core/subscription/node-name-filter";
import { syncSourceProxyGroups } from "@subboost/core/subscription/source-proxy-group";
import type {
  BuiltinRuleEdits,
  CustomProxyGroup,
  ProxyGroupAdvancedConfig,
  ProxyGroupMemberRef,
} from "@subboost/core/types/config";
import type { ParsedNode } from "@subboost/core/types/node";
import type { ConfigState, SubscriptionSource } from "../definitions";
import {
  compactBuiltinRuleEdits,
  normalizeRuleOrderForState,
  ruleTargetMatchesContainer,
} from "./proxy-group-rule-set-helpers";

export interface SyncStoreWithSourcesResult {
  changedGroups: boolean;
  patch: Partial<ConfigState>;
}

const EMPTY_ID_SET: ReadonlySet<string> = new Set();

function filterRemovedCustomMembers(
  members: ProxyGroupMemberRef[] | undefined,
  removedIds: ReadonlySet<string>
): ProxyGroupMemberRef[] | undefined {
  if (!members) return undefined;
  const next = members.filter(
    (member) => !(member.kind === "custom" && removedIds.has(member.id))
  );
  return next.length === members.length ? members : next;
}

function filterRemovedSourceIds(
  sourceIds: string[] | undefined,
  removedSourceIds: ReadonlySet<string>
): string[] | undefined {
  if (!sourceIds || removedSourceIds.size === 0) return sourceIds;
  const next = sourceIds.filter((id) => !removedSourceIds.has(id));
  return next.length === sourceIds.length ? sourceIds : next;
}

function cleanAdvancedMemberRefs(
  advanced: ProxyGroupAdvancedConfig | undefined,
  removedIds: ReadonlySet<string>,
  removedSourceIds: ReadonlySet<string>
): ProxyGroupAdvancedConfig | undefined {
  if (!advanced) return undefined;
  const extraMembers = filterRemovedCustomMembers(advanced.extraMembers, removedIds);
  const excludedMembers = filterRemovedCustomMembers(advanced.excludedMembers, removedIds);
  const memberOrder = filterRemovedCustomMembers(advanced.memberOrder, removedIds);
  const sourceIds = filterRemovedSourceIds(advanced.sourceIds, removedSourceIds);
  const sourceOrder = filterRemovedSourceIds(advanced.sourceOrder, removedSourceIds);
  if (
    extraMembers === advanced.extraMembers &&
    excludedMembers === advanced.excludedMembers &&
    memberOrder === advanced.memberOrder &&
    sourceIds === advanced.sourceIds &&
    sourceOrder === advanced.sourceOrder
  ) {
    return advanced;
  }
  const next: ProxyGroupAdvancedConfig = { ...advanced };
  if (extraMembers && extraMembers.length > 0) next.extraMembers = extraMembers;
  else delete next.extraMembers;
  if (excludedMembers && excludedMembers.length > 0) next.excludedMembers = excludedMembers;
  else delete next.excludedMembers;
  if (memberOrder && memberOrder.length > 0) next.memberOrder = memberOrder;
  else delete next.memberOrder;
  if (sourceIds && sourceIds.length > 0) next.sourceIds = sourceIds;
  else delete next.sourceIds;
  if (sourceOrder && sourceOrder.length > 0) next.sourceOrder = sourceOrder;
  else delete next.sourceOrder;
  return next;
}

function cleanProxyGroupAdvancedMap(
  proxyGroupAdvanced: ConfigState["proxyGroupAdvanced"],
  removedIds: ReadonlySet<string>,
  removedSourceIds: ReadonlySet<string>
): ConfigState["proxyGroupAdvanced"] {
  let changed = false;
  const next: ConfigState["proxyGroupAdvanced"] = {};
  for (const [moduleId, advanced] of Object.entries(proxyGroupAdvanced)) {
    const cleaned = cleanAdvancedMemberRefs(advanced, removedIds, removedSourceIds);
    if (cleaned !== advanced) changed = true;
    if (cleaned && Object.keys(cleaned).length > 0) {
      next[moduleId] = cleaned;
    } else if (cleaned === advanced) {
      next[moduleId] = advanced;
    }
  }
  return changed ? next : proxyGroupAdvanced;
}

function cleanGroupAdvancedMembers(
  group: CustomProxyGroup,
  removedIds: ReadonlySet<string>,
  removedSourceIds: ReadonlySet<string>
): CustomProxyGroup {
  const cleaned = cleanAdvancedMemberRefs(group.advanced, removedIds, removedSourceIds);
  if (cleaned === group.advanced) return group;
  if (cleaned && Object.keys(cleaned).length > 0) {
    return { ...group, advanced: cleaned };
  }
  const { advanced: _omit, ...rest } = group;
  return rest;
}

function cleanCustomProxyGroupsAdvanced(
  groups: CustomProxyGroup[],
  removedIds: ReadonlySet<string>,
  removedSourceIds: ReadonlySet<string>
): CustomProxyGroup[] {
  let changed = false;
  const next = groups.map((group) => {
    const cleaned = cleanGroupAdvancedMembers(group, removedIds, removedSourceIds);
    if (cleaned !== group) changed = true;
    return cleaned;
  });
  return changed ? next : groups;
}

function renameBuiltinRuleEdits(
  edits: BuiltinRuleEdits,
  renameMap: ReadonlyMap<string, string>
): BuiltinRuleEdits {
  let changed = false;
  const next: BuiltinRuleEdits = {};
  for (const [key, edit] of Object.entries(edits)) {
    if (typeof edit.target === "string" && renameMap.has(edit.target)) {
      next[key] = { ...edit, target: renameMap.get(edit.target)! };
      changed = true;
    } else {
      next[key] = edit;
    }
  }
  return changed ? compactBuiltinRuleEdits(next) : edits;
}

function renameDialerRelayNodes(
  relayNodes: string[],
  renameMap: ReadonlyMap<string, string>
): string[] {
  let changed = false;
  const seen = new Set<string>();
  const next: string[] = [];
  for (const relay of relayNodes) {
    const trimmed = relay.trim();
    const renamed = renameMap.get(relay) ?? renameMap.get(trimmed);
    const value = renamed ?? relay;
    const dedupKey = value.trim();
    if (renamed !== undefined) changed = true;
    if (seen.has(dedupKey)) {
      changed = true;
      continue;
    }
    seen.add(dedupKey);
    next.push(value);
  }
  return changed ? next : relayNodes;
}

export interface SyncStoreWithSourcesOptions {
  nodes?: ParsedNode[];
  nodeNameFilter?: NodeNameFilterConfig;
}

export function syncStoreWithSources(
  state: ConfigState,
  nextSources: SubscriptionSource[],
  options?: SyncStoreWithSourcesOptions
): SyncStoreWithSourcesResult {
  const reservedGroupNames = [
    ...PROXY_GROUP_MODULES.map((module) =>
      resolveProxyGroupModuleName(module, state.proxyGroupNameOverrides[module.id])
    ),
    ...state.dialerProxyGroups.map((group) => group.name.trim()).filter(Boolean),
  ];

  const candidateNodes = options?.nodes ?? state.nodes;
  const effectiveNodes = resolveNodeNameFilter(
    candidateNodes,
    normalizeNodeNameFilterConfig(options?.nodeNameFilter ?? state.nodeNameFilter)
  ).effectiveNodes;

  const synced = syncSourceProxyGroups({
    sources: nextSources,
    customProxyGroups: state.customProxyGroups,
    reservedGroupNames,
    nodes: effectiveNodes,
  });

  const sameGroups =
    synced.removedGroupIds.length === 0 &&
    synced.renamedGroups.length === 0 &&
    synced.customProxyGroups.length === state.customProxyGroups.length &&
    synced.customProxyGroups.every((group, index) => {
      const prev = state.customProxyGroups[index];
      return (
        group.id === prev.id &&
        group.name === prev.name &&
        group.sourceId === prev.sourceId &&
        group.sourceRegion === prev.sourceRegion
      );
    });

  const nextSourceIds = new Set(nextSources.map((source) => source.id));
  const removedSourceIds = new Set(
    state.sources.map((source) => source.id).filter((id) => !nextSourceIds.has(id))
  );

  if (sameGroups) {
    if (removedSourceIds.size === 0) {
      return {
        changedGroups: false,
        patch: { sources: nextSources },
      };
    }

    const nextProxyGroupAdvanced = cleanProxyGroupAdvancedMap(
      state.proxyGroupAdvanced,
      EMPTY_ID_SET,
      removedSourceIds
    );
    const nextCustomProxyGroups = cleanCustomProxyGroupsAdvanced(
      state.customProxyGroups,
      EMPTY_ID_SET,
      removedSourceIds
    );
    if (
      nextProxyGroupAdvanced === state.proxyGroupAdvanced &&
      nextCustomProxyGroups === state.customProxyGroups
    ) {
      return {
        changedGroups: false,
        patch: { sources: nextSources },
      };
    }

    return {
      changedGroups: true,
      patch: {
        sources: nextSources,
        ...(nextProxyGroupAdvanced !== state.proxyGroupAdvanced
          ? { proxyGroupAdvanced: nextProxyGroupAdvanced }
          : {}),
        ...(nextCustomProxyGroups !== state.customProxyGroups
          ? { customProxyGroups: nextCustomProxyGroups }
          : {}),
      },
    };
  }

  const removedIdSet = new Set(synced.removedGroupIds);
  let nextCustomRules = state.customRules;
  let nextCustomRuleSets = state.customRuleSets;
  let nextBuiltinRuleEdits = state.builtinRuleEdits;
  let nextGroupListeners = state.groupListeners;
  let nextProxyGroupAdvanced = state.proxyGroupAdvanced;
  let nextDialerProxyGroups = state.dialerProxyGroups;
  let nextCustomProxyGroups = synced.customProxyGroups;

  if (removedIdSet.size > 0) {
    const removedGroups = state.customProxyGroups.filter((group) =>
      removedIdSet.has(group.id)
    );
    const removedTargets = removedGroups.map((group) => ({
      target: { kind: "custom" as const, id: group.id },
      legacyName: group.name.trim(),
    }));
    const matchesAnyRemoved = (target: Parameters<typeof ruleTargetMatchesContainer>[0]) =>
      removedTargets.some((item) =>
        ruleTargetMatchesContainer(target, item.target, item.legacyName, state)
      );

    nextCustomRules = nextCustomRules.filter((rule) => !matchesAnyRemoved(rule.target));
    nextCustomRuleSets = nextCustomRuleSets.filter((ruleSet) => !matchesAnyRemoved(ruleSet.target));
    nextBuiltinRuleEdits = compactBuiltinRuleEdits(
      Object.fromEntries(
        Object.entries(nextBuiltinRuleEdits).map(([key, edit]) => {
          if (!matchesAnyRemoved(edit.target)) return [key, edit];
          const { target: _omit, ...rest } = edit;
          return [key, rest];
        })
      )
    );
    nextGroupListeners = nextGroupListeners.filter(
      (binding) => !(binding.target.kind === "custom" && removedIdSet.has(binding.target.id))
    );

    const survivingPreRenameGroups = state.customProxyGroups.filter(
      (group) => !removedIdSet.has(group.id)
    );
    const survivingRelayNames = new Set([
      "DIRECT",
      ...candidateNodes.map((node) => node.name.trim()).filter(Boolean),
      ...getValidDialerRelayGroupNames({
        customProxyGroups: survivingPreRenameGroups,
        enabledGroups: state.enabledProxyGroups,
        proxyGroupNameOverrides: state.proxyGroupNameOverrides,
      }),
    ]);
    const removedGroupNames = new Set(
      removedTargets
        .map((item) => item.legacyName)
        .filter((name) => Boolean(name) && !survivingRelayNames.has(name))
    );
    if (removedGroupNames.size > 0) {
      nextDialerProxyGroups = nextDialerProxyGroups.map((group) => ({
        ...group,
        relayNodes: group.relayNodes.filter((relay) => !removedGroupNames.has(relay.trim())),
      }));
    }
  }

  if (removedIdSet.size > 0 || removedSourceIds.size > 0) {
    nextProxyGroupAdvanced = cleanProxyGroupAdvancedMap(
      nextProxyGroupAdvanced,
      removedIdSet,
      removedSourceIds
    );
    nextCustomProxyGroups = cleanCustomProxyGroupsAdvanced(
      nextCustomProxyGroups,
      removedIdSet,
      removedSourceIds
    );
  }

  if (synced.renamedGroups.length > 0) {
    const renameMap = new Map<string, string>();
    for (const { from, to } of synced.renamedGroups) {
      renameMap.set(from, to);
      renameMap.set(from.trim(), to);
    }

    nextCustomRules = nextCustomRules.map((rule) =>
      typeof rule.target === "string" && renameMap.has(rule.target)
        ? { ...rule, target: renameMap.get(rule.target)! }
        : rule
    );
    nextCustomRuleSets = nextCustomRuleSets.map((ruleSet) =>
      typeof ruleSet.target === "string" && renameMap.has(ruleSet.target)
        ? { ...ruleSet, target: renameMap.get(ruleSet.target)! }
        : ruleSet
    );
    nextBuiltinRuleEdits = renameBuiltinRuleEdits(nextBuiltinRuleEdits, renameMap);
    nextDialerProxyGroups = nextDialerProxyGroups.map((group) => ({
      ...group,
      relayNodes: renameDialerRelayNodes(group.relayNodes, renameMap),
    }));
  }

  const nextRuleOrder = normalizeRuleOrderForState({
    ...state,
    customProxyGroups: nextCustomProxyGroups,
    customRules: nextCustomRules,
    customRuleSets: nextCustomRuleSets,
    builtinRuleEdits: nextBuiltinRuleEdits,
  });

  return {
    changedGroups: true,
    patch: {
      sources: nextSources,
      customProxyGroups: nextCustomProxyGroups,
      customRules: nextCustomRules,
      customRuleSets: nextCustomRuleSets,
      builtinRuleEdits: nextBuiltinRuleEdits,
      proxyGroupAdvanced: nextProxyGroupAdvanced,
      groupListeners: nextGroupListeners,
      dialerProxyGroups: nextDialerProxyGroups,
      ruleOrder: nextRuleOrder,
    },
  };
}

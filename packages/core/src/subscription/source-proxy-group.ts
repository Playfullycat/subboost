import { REGION_PRESETS, detectNodeRegions, isNodeRegion } from "@subboost/core/proxy-group-advanced";
import { isSubscriptionInfoNodeName } from "@subboost/core/subscription/info-node-name";
import { getNodeSourceIds } from "@subboost/core/subscription/node-source-state";
import type { CustomProxyGroup, NodeRegion } from "@subboost/core/types/config";
import type { ParsedNode } from "@subboost/core/types/node";

export const SOURCE_PROXY_GROUP_ID_PREFIX = "source-group:";
export const SOURCE_REGION_PROXY_GROUP_ID_PREFIX = "source-region-group:";
export const DEFAULT_SOURCE_PROXY_GROUP_EMOJI = "📦";

export interface SourceProxyGroupDescriptor {
  id: string;
  type: "url" | "yaml" | "nodes";
  remark?: string;
  tag?: string;
  standaloneGroup?: boolean;
  regionGroups?: boolean;
}

export interface SyncSourceProxyGroupsParams {
  sources: readonly SourceProxyGroupDescriptor[];
  customProxyGroups: readonly CustomProxyGroup[];
  reservedGroupNames?: readonly string[];
  nodes?: readonly ParsedNode[];
}

export interface SyncSourceProxyGroupsResult {
  customProxyGroups: CustomProxyGroup[];
  removedGroupIds: string[];
  renamedGroups: Array<{ id: string; from: string; to: string }>;
}

function parseSourceRegionProxyGroupId(
  id: string
): { sourceId: string; region: NodeRegion } | null {
  if (!id.startsWith(SOURCE_REGION_PROXY_GROUP_ID_PREFIX)) return null;
  const rest = id.slice(SOURCE_REGION_PROXY_GROUP_ID_PREFIX.length);
  const separatorIndex = rest.lastIndexOf(":");
  if (separatorIndex <= 0) return null;
  const sourceId = rest.slice(0, separatorIndex).trim();
  const region = rest.slice(separatorIndex + 1).trim();
  if (!sourceId || !isNodeRegion(region)) return null;
  return { sourceId, region };
}

export function buildSourceProxyGroupId(sourceId: string): string {
  return `${SOURCE_PROXY_GROUP_ID_PREFIX}${sourceId.trim()}`;
}

export function buildSourceRegionProxyGroupId(sourceId: string, region: NodeRegion): string {
  return `${SOURCE_REGION_PROXY_GROUP_ID_PREFIX}${sourceId.trim()}:${region}`;
}

export function getSourceIdFromProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceId"> | null | undefined
): string | null {
  if (!group) return null;
  if (typeof group.sourceId === "string") {
    const trimmedSourceId = group.sourceId.trim();
    if (trimmedSourceId.length > 0) return trimmedSourceId;
  }
  if (typeof group.id === "string") {
    if (group.id.startsWith(SOURCE_PROXY_GROUP_ID_PREFIX)) {
      const derived = group.id.slice(SOURCE_PROXY_GROUP_ID_PREFIX.length).trim();
      return derived.length > 0 ? derived : null;
    }
    const parsedRegion = parseSourceRegionProxyGroupId(group.id);
    if (parsedRegion) return parsedRegion.sourceId;
  }
  return null;
}

export function getSourceRegionFromProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceRegion"> | null | undefined
): NodeRegion | null {
  if (!group) return null;
  if (isNodeRegion(group.sourceRegion)) return group.sourceRegion;
  if (typeof group.id === "string") {
    const parsedRegion = parseSourceRegionProxyGroupId(group.id);
    if (parsedRegion) return parsedRegion.region;
  }
  return null;
}

export function isSourceBoundProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceId"> | null | undefined
): boolean {
  return getSourceIdFromProxyGroup(group) !== null;
}

export function isSourceRegionProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceId" | "sourceRegion"> | null | undefined
): boolean {
  return getSourceIdFromProxyGroup(group) !== null && getSourceRegionFromProxyGroup(group) !== null;
}

export function isSourceStandaloneProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceId" | "sourceRegion"> | null | undefined
): boolean {
  return getSourceIdFromProxyGroup(group) !== null && getSourceRegionFromProxyGroup(group) === null;
}

function defaultSourceTypeLabel(type: SourceProxyGroupDescriptor["type"]): string {
  switch (type) {
    case "url":
      return "订阅链接";
    case "yaml":
      return "YAML 配置";
    case "nodes":
      return "节点链接";
    default:
      return "导入源";
  }
}

export function resolveDefaultSourceBaseLabel(
  source: Pick<SourceProxyGroupDescriptor, "type" | "remark" | "tag">,
  order: number,
  total: number
): string {
  const remark = typeof source.remark === "string" ? source.remark.trim() : "";
  if (remark) return remark;

  const tag = typeof source.tag === "string" ? source.tag.trim() : "";
  const base = tag || defaultSourceTypeLabel(source.type);
  return total > 1 ? `${base} #${Math.max(1, Math.floor(order))}` : base;
}

function allocateUniqueGroupName(candidate: string, takenNames: Set<string>): string {
  let uniqueName = candidate;
  let suffix = 2;
  while (takenNames.has(uniqueName)) {
    uniqueName = `${candidate} (${suffix})`;
    suffix += 1;
  }
  takenNames.add(uniqueName);
  return uniqueName;
}

export function syncSourceProxyGroups(
  params: SyncSourceProxyGroupsParams
): SyncSourceProxyGroupsResult {
  const existingSourceGroups: CustomProxyGroup[] = [];
  const existingStandaloneBySourceId = new Map<string, CustomProxyGroup>();
  const existingRegionByKey = new Map<string, CustomProxyGroup>();
  const nonSourceGroups: CustomProxyGroup[] = [];

  for (const group of params.customProxyGroups) {
    const sourceId = getSourceIdFromProxyGroup(group);
    if (sourceId !== null) {
      existingSourceGroups.push(group);
      const sourceRegion = getSourceRegionFromProxyGroup(group);
      if (sourceRegion !== null) {
        const regionKey = `${sourceId}\u0000${sourceRegion}`;
        if (!existingRegionByKey.has(regionKey)) {
          existingRegionByKey.set(regionKey, group);
        }
      } else if (!existingStandaloneBySourceId.has(sourceId)) {
        existingStandaloneBySourceId.set(sourceId, group);
      }
    } else {
      nonSourceGroups.push(group);
    }
  }

  const takenNames = new Set<string>();
  for (const name of params.reservedGroupNames ?? []) {
    const trimmed = name.trim();
    if (trimmed) takenNames.add(trimmed);
  }
  for (const group of nonSourceGroups) {
    const trimmed = group.name.trim();
    if (trimmed) takenNames.add(trimmed);
  }

  const syncedSourceGroups: CustomProxyGroup[] = [];
  const keptGroupIds = new Set<string>();
  const renamedGroups: Array<{ id: string; from: string; to: string }> = [];
  const seenSourceIds = new Set<string>();

  for (let index = 0; index < params.sources.length; index += 1) {
    const source = params.sources[index];
    const sourceId = source.id.trim();
    if (!sourceId || seenSourceIds.has(sourceId)) {
      continue;
    }
    seenSourceIds.add(sourceId);

    if (source.standaloneGroup !== true && source.regionGroups !== true) {
      continue;
    }

    const baseLabel = resolveDefaultSourceBaseLabel(source, index + 1, params.sources.length);

    if (source.standaloneGroup === true) {
      const existingStandalone = existingStandaloneBySourceId.get(sourceId);
      if (existingStandalone) keptGroupIds.add(existingStandalone.id);

      const emoji = existingStandalone ? existingStandalone.emoji.trim() : DEFAULT_SOURCE_PROXY_GROUP_EMOJI;
      const candidate = emoji ? `${emoji} ${baseLabel}`.trim() : baseLabel;
      const uniqueName = allocateUniqueGroupName(candidate, takenNames);

      const id = existingStandalone?.id || buildSourceProxyGroupId(sourceId);
      if (existingStandalone && existingStandalone.name !== uniqueName) {
        renamedGroups.push({ id, from: existingStandalone.name, to: uniqueName });
      }

      syncedSourceGroups.push({
        id,
        sourceId,
        name: uniqueName,
        emoji,
        ...(existingStandalone?.enabled !== undefined ? { enabled: existingStandalone.enabled } : {}),
        ...(existingStandalone?.description ? { description: existingStandalone.description } : {}),
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: existingStandalone?.groupType ?? "select",
        ...(existingStandalone?.strategy !== undefined ? { strategy: existingStandalone.strategy } : {}),
        advanced: {
          ...(existingStandalone?.advanced ?? {}),
          sourceIds: [sourceId],
        },
      });
    }

    if (source.regionGroups === true) {
      const activeRegions = new Set<NodeRegion>();
      for (const node of params.nodes ?? []) {
        if (isSubscriptionInfoNodeName(node.name) || !getNodeSourceIds(node).includes(sourceId)) {
          continue;
        }
        for (const region of detectNodeRegions(node.name)) {
          activeRegions.add(region);
        }
      }

      for (const preset of REGION_PRESETS) {
        if (!activeRegions.has(preset.id)) {
          continue;
        }

        const existingRegion = existingRegionByKey.get(`${sourceId}\u0000${preset.id}`);
        if (existingRegion) keptGroupIds.add(existingRegion.id);

        const emoji = existingRegion ? existingRegion.emoji.trim() : preset.emoji;
        const groupBaseName = `${baseLabel}-${preset.label}`;
        const candidate = emoji ? `${emoji} ${groupBaseName}`.trim() : groupBaseName;
        const uniqueName = allocateUniqueGroupName(candidate, takenNames);

        const id = existingRegion?.id || buildSourceRegionProxyGroupId(sourceId, preset.id);
        if (existingRegion && existingRegion.name !== uniqueName) {
          renamedGroups.push({ id, from: existingRegion.name, to: uniqueName });
        }

        syncedSourceGroups.push({
          id,
          sourceId,
          sourceRegion: preset.id,
          name: uniqueName,
          emoji,
          ...(existingRegion?.enabled !== undefined ? { enabled: existingRegion.enabled } : {}),
          ...(existingRegion?.description ? { description: existingRegion.description } : {}),
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: existingRegion?.groupType ?? "url-test",
          ...(existingRegion?.strategy !== undefined ? { strategy: existingRegion.strategy } : {}),
          advanced: {
            ...(existingRegion?.advanced ?? {}),
            sourceIds: [sourceId],
            regions: [preset.id],
          },
        });
      }
    }
  }

  const removedGroupIds: string[] = [];
  for (const group of existingSourceGroups) {
    if (!keptGroupIds.has(group.id)) {
      removedGroupIds.push(group.id);
    }
  }

  return {
    customProxyGroups: [...syncedSourceGroups, ...nonSourceGroups],
    removedGroupIds,
    renamedGroups,
  };
}

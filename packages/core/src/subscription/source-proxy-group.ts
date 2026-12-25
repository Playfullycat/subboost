import type { CustomProxyGroup } from "@subboost/core/types/config";

export const SOURCE_PROXY_GROUP_ID_PREFIX = "source-group:";
export const DEFAULT_SOURCE_PROXY_GROUP_EMOJI = "📦";

export interface SourceProxyGroupDescriptor {
  id: string;
  type: "url" | "yaml" | "nodes";
  remark?: string;
  tag?: string;
  standaloneGroup?: boolean;
}

export interface SyncSourceProxyGroupsParams {
  sources: readonly SourceProxyGroupDescriptor[];
  customProxyGroups: readonly CustomProxyGroup[];
  reservedGroupNames?: readonly string[];
}

export interface SyncSourceProxyGroupsResult {
  customProxyGroups: CustomProxyGroup[];
  removedGroupIds: string[];
  renamedGroups: Array<{ id: string; from: string; to: string }>;
}

export function buildSourceProxyGroupId(sourceId: string): string {
  return `${SOURCE_PROXY_GROUP_ID_PREFIX}${sourceId.trim()}`;
}

export function getSourceIdFromProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceId"> | null | undefined
): string | null {
  if (!group) return null;
  if (typeof group.sourceId === "string") {
    const trimmedSourceId = group.sourceId.trim();
    if (trimmedSourceId.length > 0) return trimmedSourceId;
  }
  if (typeof group.id === "string" && group.id.startsWith(SOURCE_PROXY_GROUP_ID_PREFIX)) {
    const derived = group.id.slice(SOURCE_PROXY_GROUP_ID_PREFIX.length).trim();
    return derived.length > 0 ? derived : null;
  }
  return null;
}

export function isSourceBoundProxyGroup(
  group: Pick<CustomProxyGroup, "id" | "sourceId"> | null | undefined
): boolean {
  return getSourceIdFromProxyGroup(group) !== null;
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

export function syncSourceProxyGroups(
  params: SyncSourceProxyGroupsParams
): SyncSourceProxyGroupsResult {
  const existingSourceGroups: CustomProxyGroup[] = [];
  const existingBySourceId = new Map<string, CustomProxyGroup>();
  const nonSourceGroups: CustomProxyGroup[] = [];

  for (const group of params.customProxyGroups) {
    const sourceId = getSourceIdFromProxyGroup(group);
    if (sourceId !== null) {
      existingSourceGroups.push(group);
      if (!existingBySourceId.has(sourceId)) {
        existingBySourceId.set(sourceId, group);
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
    if (!sourceId || source.standaloneGroup !== true || seenSourceIds.has(sourceId)) {
      continue;
    }
    seenSourceIds.add(sourceId);

    const existing = existingBySourceId.get(sourceId);
    if (existing) keptGroupIds.add(existing.id);

    const emoji = existing ? existing.emoji.trim() : DEFAULT_SOURCE_PROXY_GROUP_EMOJI;
    const baseLabel = resolveDefaultSourceBaseLabel(source, index + 1, params.sources.length);
    const candidate = emoji ? `${emoji} ${baseLabel}`.trim() : baseLabel;

    let uniqueName = candidate;
    let suffix = 2;
    while (takenNames.has(uniqueName)) {
      uniqueName = `${candidate} (${suffix})`;
      suffix += 1;
    }
    takenNames.add(uniqueName);

    const id = existing?.id || buildSourceProxyGroupId(sourceId);
    if (existing && existing.name !== uniqueName) {
      renamedGroups.push({ id, from: existing.name, to: uniqueName });
    }

    syncedSourceGroups.push({
      id,
      sourceId,
      name: uniqueName,
      emoji,
      ...(existing?.enabled !== undefined ? { enabled: existing.enabled } : {}),
      ...(existing?.description ? { description: existing.description } : {}),
      memberSource: "filtered-nodes",
      includeInGroupMembers: true,
      groupType: existing?.groupType ?? "select",
      ...(existing?.strategy !== undefined ? { strategy: existing.strategy } : {}),
      advanced: {
        ...(existing?.advanced ?? {}),
        sourceIds: [sourceId],
      },
    });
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

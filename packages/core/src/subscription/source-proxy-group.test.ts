import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOURCE_PROXY_GROUP_EMOJI,
  SOURCE_PROXY_GROUP_ID_PREFIX,
  SOURCE_REGION_PROXY_GROUP_ID_PREFIX,
  buildSourceProxyGroupId,
  buildSourceRegionProxyGroupId,
  getSourceIdFromProxyGroup,
  getSourceRegionFromProxyGroup,
  isSourceBoundProxyGroup,
  isSourceRegionProxyGroup,
  isSourceStandaloneProxyGroup,
  resolveDefaultSourceBaseLabel,
  syncSourceProxyGroups,
} from "./source-proxy-group";
import { normalizeRuleModelFromConfig } from "@subboost/core/rules/rule-model";
import { buildGenerateOptionsFromConfig } from "./config-utils";
import { withNodeSourceId } from "./node-source-state";
import type { CustomProxyGroup } from "@subboost/core/types/config";
import type { ParsedNode } from "@subboost/core/types/node";

function makeNode(name: string, sourceId?: string): ParsedNode {
  const base = {
    name,
    type: "ss",
    server: "node.example.com",
    port: 8388,
    cipher: "aes-128-gcm",
    password: "secret",
  } as ParsedNode;
  return sourceId ? withNodeSourceId(base, sourceId) : base;
}

describe("source-proxy-group", () => {
  it("builds and detects source-bound proxy group identifiers", () => {
    expect(SOURCE_PROXY_GROUP_ID_PREFIX).toBe("source-group:");
    expect(SOURCE_REGION_PROXY_GROUP_ID_PREFIX).toBe("source-region-group:");
    expect(DEFAULT_SOURCE_PROXY_GROUP_EMOJI).toBe("📦");
    expect(buildSourceProxyGroupId(" src-1 ")).toBe("source-group:src-1");
    expect(buildSourceRegionProxyGroupId(" src-1 ", "us")).toBe("source-region-group:src-1:us");

    expect(getSourceIdFromProxyGroup(null)).toBeNull();
    expect(getSourceIdFromProxyGroup(undefined)).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: 123 as never })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "custom-1" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "custom-1", sourceId: "   " })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-group:   " })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-region-group:" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-region-group:src-1" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-region-group::us" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-region-group:   :us" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-region-group:src-1:bad" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "custom-1", sourceId: " src-a " })).toBe("src-a");
    expect(getSourceIdFromProxyGroup({ id: "source-group: src-b " })).toBe("src-b");
    expect(getSourceIdFromProxyGroup({ id: "source-region-group: src:c :hk" })).toBe("src:c");

    expect(getSourceRegionFromProxyGroup(null)).toBeNull();
    expect(getSourceRegionFromProxyGroup(undefined)).toBeNull();
    expect(getSourceRegionFromProxyGroup({ id: 123 as never })).toBeNull();
    expect(getSourceRegionFromProxyGroup({ id: "source-group:src-a" })).toBeNull();
    expect(getSourceRegionFromProxyGroup({ id: "source-region-group:src-a:bad" })).toBeNull();
    expect(getSourceRegionFromProxyGroup({ id: "custom-1", sourceRegion: "jp" })).toBe("jp");
    expect(getSourceRegionFromProxyGroup({ id: "source-region-group:src-a:other" })).toBe("other");

    expect(isSourceBoundProxyGroup(null)).toBe(false);
    expect(isSourceBoundProxyGroup(undefined)).toBe(false);
    expect(isSourceBoundProxyGroup({ id: "custom-1" })).toBe(false);
    expect(isSourceBoundProxyGroup({ id: "source-group:" })).toBe(false);
    expect(isSourceBoundProxyGroup({ id: "custom-1", sourceId: "src-a" })).toBe(true);
    expect(isSourceBoundProxyGroup({ id: "source-group:src-b" })).toBe(true);
    expect(isSourceBoundProxyGroup({ id: "source-region-group:src-b:us" })).toBe(true);

    expect(isSourceRegionProxyGroup(null)).toBe(false);
    expect(isSourceRegionProxyGroup({ id: "custom-1", sourceRegion: "us" })).toBe(false);
    expect(isSourceRegionProxyGroup({ id: "source-group:src-a", sourceId: "src-a" })).toBe(false);
    expect(isSourceRegionProxyGroup({ id: "source-region-group:src-a:us" })).toBe(true);
    expect(isSourceRegionProxyGroup({ id: "custom-reg", sourceId: "src-a", sourceRegion: "hk" })).toBe(true);

    expect(isSourceStandaloneProxyGroup(null)).toBe(false);
    expect(isSourceStandaloneProxyGroup({ id: "custom-1" })).toBe(false);
    expect(isSourceStandaloneProxyGroup({ id: "source-region-group:src-a:us" })).toBe(false);
    expect(isSourceStandaloneProxyGroup({ id: "source-group:src-a" })).toBe(true);
    expect(isSourceStandaloneProxyGroup({ id: "custom-src", sourceId: "src-a" })).toBe(true);
  });

  it("resolves default base labels from remark, tag, or source type", () => {
    expect(resolveDefaultSourceBaseLabel({ type: "url", remark: " 主力机场 ", tag: "VIP" }, 2, 3)).toBe("主力机场");
    expect(resolveDefaultSourceBaseLabel({ type: "url", remark: "   ", tag: " 专线 " }, 1, 1)).toBe("专线");
    expect(resolveDefaultSourceBaseLabel({ type: "url", tag: " 专线 " }, 2, 3)).toBe("专线 #2");
    expect(resolveDefaultSourceBaseLabel({ type: "url" }, 1, 1)).toBe("订阅链接");
    expect(resolveDefaultSourceBaseLabel({ type: "url" }, 0, 2)).toBe("订阅链接 #1");
    expect(resolveDefaultSourceBaseLabel({ type: "yaml" }, 2, 3)).toBe("YAML 配置 #2");
    expect(resolveDefaultSourceBaseLabel({ type: "nodes" }, 3, 3)).toBe("节点链接 #3");
    expect(resolveDefaultSourceBaseLabel({ type: "custom" as never }, 1, 1)).toBe("导入源");
  });

  it("creates source-bound groups ahead of user groups and deduplicates colliding names", () => {
    const userGroup: CustomProxyGroup = {
      id: "user-1",
      name: "📦 主力 (2)",
      emoji: "📦",
      groupType: "select",
    };
    const blankNameUserGroup: CustomProxyGroup = {
      id: "user-blank",
      name: "   ",
      emoji: "",
      groupType: "select",
    };

    const result = syncSourceProxyGroups({
      sources: [
        { id: "s1", type: "url", remark: "主力", standaloneGroup: true },
        { id: "s2", type: "yaml", remark: "主力", standaloneGroup: true },
        { id: "s3", type: "nodes", standaloneGroup: false },
      ],
      customProxyGroups: [userGroup, blankNameUserGroup],
      reservedGroupNames: ["🚀 节点选择", "📦 主力", "   "],
    });

    expect(result.removedGroupIds).toEqual([]);
    expect(result.renamedGroups).toEqual([]);
    expect(result.customProxyGroups).toEqual([
      {
        id: "source-group:s1",
        sourceId: "s1",
        name: "📦 主力 (3)",
        emoji: "📦",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "select",
        advanced: { sourceIds: ["s1"] },
      },
      {
        id: "source-group:s2",
        sourceId: "s2",
        name: "📦 主力 (4)",
        emoji: "📦",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "select",
        advanced: { sourceIds: ["s2"] },
      },
      userGroup,
      blankNameUserGroup,
    ]);
  });
  it("preserves existing group settings, tracks renames, and records removed or duplicate groups", () => {
    const result = syncSourceProxyGroups({
      sources: [
        { id: "  ", type: "url", standaloneGroup: true },
        { id: "s-keep", type: "url", remark: "新备注", standaloneGroup: true },
        { id: "s-keep", type: "url", remark: "重复源ID忽略", standaloneGroup: true },
        { id: "s-no-emoji", type: "yaml", tag: "专线", standaloneGroup: true },
        { id: "s-disabled", type: "nodes", standaloneGroup: false },
      ],
      customProxyGroups: [
        {
          id: "source-group:s-keep",
          sourceId: "s-keep",
          name: "🇺🇸 旧备注",
          emoji: " 🇺🇸 ",
          enabled: false,
          description: "主力专线",
          groupType: "load-balance",
          strategy: "round-robin",
          advanced: { includeRegex: "HK", sourceIds: ["stale"] },
        },
        {
          id: "dup-s-keep",
          sourceId: "s-keep",
          name: "📦 重复旧组",
          emoji: "📦",
          groupType: "select",
        },
        {
          id: "source-group:s-no-emoji",
          name: "专线 #3",
          emoji: "",
          groupType: "url-test",
        },
        {
          id: "source-group:s-disabled",
          sourceId: "s-disabled",
          name: "📦 已关闭独立分组",
          emoji: "📦",
          groupType: "select",
        },
        {
          id: "source-group:s-deleted",
          sourceId: "s-deleted",
          name: "📦 已删除源",
          emoji: "📦",
          groupType: "select",
        },
      ],
    });

    expect(result.customProxyGroups).toEqual([
      {
        id: "source-group:s-keep",
        sourceId: "s-keep",
        name: "🇺🇸 新备注",
        emoji: "🇺🇸",
        enabled: false,
        description: "主力专线",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "load-balance",
        strategy: "round-robin",
        advanced: { includeRegex: "HK", sourceIds: ["s-keep"] },
      },
      {
        id: "source-group:s-no-emoji",
        sourceId: "s-no-emoji",
        name: "专线 #4",
        emoji: "",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "url-test",
        advanced: { sourceIds: ["s-no-emoji"] },
      },
    ]);
    expect(result.renamedGroups).toEqual([
      { id: "source-group:s-keep", from: "🇺🇸 旧备注", to: "🇺🇸 新备注" },
      { id: "source-group:s-no-emoji", from: "专线 #3", to: "专线 #4" },
    ]);
    expect(result.removedGroupIds).toEqual([
      "dup-s-keep",
      "source-group:s-disabled",
      "source-group:s-deleted",
    ]);
  });

  it("keeps unchanged group names out of renamedGroups and round-trips sourceId through normalizers", () => {
    const unchanged = syncSourceProxyGroups({
      sources: [{ id: "s1", type: "url", standaloneGroup: true }],
      customProxyGroups: [
        {
          id: "source-group:s1",
          sourceId: "s1",
          name: "📦 订阅链接",
          emoji: "📦",
          groupType: "select",
        },
      ],
    });
    expect(unchanged.renamedGroups).toEqual([]);
    expect(unchanged.removedGroupIds).toEqual([]);

    const rawConfig = {
      customProxyGroups: [
        {
          id: "source-group:s1",
          sourceId: " s1 ",
          name: "📦 订阅链接",
          emoji: "📦",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "select",
        },
        {
          id: "user-group",
          sourceId: "   ",
          name: "User Group",
          emoji: "",
          groupType: "select",
        },
      ],
    };

    const ruleModel = normalizeRuleModelFromConfig(rawConfig);
    expect(ruleModel.customProxyGroups[0]?.sourceId).toBe("s1");
    expect(ruleModel.customProxyGroups[1]).not.toHaveProperty("sourceId");

    const generateOpts = buildGenerateOptionsFromConfig(
      {
        ...rawConfig,
        dialerProxyGroups: [
          { id: "d1", name: "Relay", type: "load-balance", relayNodes: ["A"], targetNodes: ["B"] },
        ],
        groupListeners: [
          { target: { kind: "custom", id: "source-group:s1" }, port: 7895 },
          { id: "dup", target: { kind: "custom", id: "source-group:s1" }, port: 7896 },
        ],
      },
      { nodes: [] }
    );
    expect(generateOpts.customProxyGroups?.[0]?.sourceId).toBe("s1");
    expect(generateOpts.customProxyGroups?.[1]).not.toHaveProperty("sourceId");
    expect(generateOpts.groupListeners).toEqual([
      { id: "group_listener_1", target: { kind: "custom", id: "source-group:s1" }, port: 7895 },
    ]);
  });

  it("syncs active per-source region sub-groups in REGION_PRESETS order, preserves edits, and removes stale regions", () => {
    const nodes: ParsedNode[] = [
      makeNode("剩余流量: 80GB | TR", "s1"),
      makeNode("🇷🇺 Russia-01", "s1"),
      makeNode("🇭🇰➡️🇯🇵 港日专线", "s1"),
      makeNode("US01", "s1"),
      makeNode("Relay Node", "s1"),
      makeNode("🇩🇪 德国-01", "s2"),
      makeNode("Unattributed"),
    ];

    const result = syncSourceProxyGroups({
      sources: [
        { id: "s1", type: "url", remark: "赔钱", standaloneGroup: true, regionGroups: true },
        { id: "s2", type: "url", remark: "专线", standaloneGroup: false, regionGroups: true },
      ],
      nodes,
      reservedGroupNames: ["🇺🇸 赔钱-美国"],
      customProxyGroups: [
        {
          id: "source-region-group:s1:hk",
          sourceId: "s1",
          sourceRegion: "hk",
          name: "🇭🇰 旧名-香港",
          emoji: " 🇭🇰 ",
          enabled: false,
          description: "港线",
          groupType: "load-balance",
          strategy: "round-robin",
          advanced: { includeRegex: "专线", sourceIds: ["old"], regions: ["tw"] },
        },
        {
          id: "dup-region-hk",
          sourceId: "s1",
          sourceRegion: "hk",
          name: "🇭🇰 重复香港",
          emoji: "🇭🇰",
          groupType: "url-test",
        },
        {
          id: "source-region-group:s1:jp",
          name: "赔钱-日本",
          emoji: "",
          groupType: "fallback",
        },
        {
          id: "source-region-group:s1:sg",
          sourceId: "s1",
          sourceRegion: "sg",
          name: "🇸🇬 赔钱-新加坡",
          emoji: "🇸🇬",
          groupType: "url-test",
        },
        {
          id: "source-group:s2",
          sourceId: "s2",
          name: "📦 专线",
          emoji: "📦",
          groupType: "select",
        },
      ],
    });

    expect(result.customProxyGroups).toEqual([
      {
        id: "source-group:s1",
        sourceId: "s1",
        name: "📦 赔钱",
        emoji: "📦",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "select",
        advanced: { sourceIds: ["s1"] },
      },
      {
        id: "source-region-group:s1:us",
        sourceId: "s1",
        sourceRegion: "us",
        name: "🇺🇸 赔钱-美国 (2)",
        emoji: "🇺🇸",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "url-test",
        advanced: { sourceIds: ["s1"], regions: ["us"] },
      },
      {
        id: "source-region-group:s1:hk",
        sourceId: "s1",
        sourceRegion: "hk",
        name: "🇭🇰 赔钱-香港",
        emoji: "🇭🇰",
        enabled: false,
        description: "港线",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "load-balance",
        strategy: "round-robin",
        advanced: { includeRegex: "专线", sourceIds: ["s1"], regions: ["hk"] },
      },
      {
        id: "source-region-group:s1:jp",
        sourceId: "s1",
        sourceRegion: "jp",
        name: "赔钱-日本",
        emoji: "",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "fallback",
        advanced: { sourceIds: ["s1"], regions: ["jp"] },
      },
      {
        id: "source-region-group:s1:ru",
        sourceId: "s1",
        sourceRegion: "ru",
        name: "🇷🇺 赔钱-俄罗斯",
        emoji: "🇷🇺",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "url-test",
        advanced: { sourceIds: ["s1"], regions: ["ru"] },
      },
      {
        id: "source-region-group:s1:other",
        sourceId: "s1",
        sourceRegion: "other",
        name: "🌐 赔钱-其他",
        emoji: "🌐",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "url-test",
        advanced: { sourceIds: ["s1"], regions: ["other"] },
      },
      {
        id: "source-region-group:s2:de",
        sourceId: "s2",
        sourceRegion: "de",
        name: "🇩🇪 专线-德国",
        emoji: "🇩🇪",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "url-test",
        advanced: { sourceIds: ["s2"], regions: ["de"] },
      },
    ]);
    expect(result.renamedGroups).toEqual([
      { id: "source-region-group:s1:hk", from: "🇭🇰 旧名-香港", to: "🇭🇰 赔钱-香港" },
    ]);
    expect(result.removedGroupIds).toEqual([
      "dup-region-hk",
      "source-region-group:s1:sg",
      "source-group:s2",
    ]);

    const withoutNodes = syncSourceProxyGroups({
      sources: [{ id: "s1", type: "url", remark: "赔钱", regionGroups: true }],
      customProxyGroups: result.customProxyGroups,
    });
    expect(withoutNodes.customProxyGroups).toEqual([]);
    expect(withoutNodes.removedGroupIds).toHaveLength(result.customProxyGroups.length);
  });
});

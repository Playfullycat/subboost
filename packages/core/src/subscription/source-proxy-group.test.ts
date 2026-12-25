import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOURCE_PROXY_GROUP_EMOJI,
  SOURCE_PROXY_GROUP_ID_PREFIX,
  buildSourceProxyGroupId,
  getSourceIdFromProxyGroup,
  isSourceBoundProxyGroup,
  resolveDefaultSourceBaseLabel,
  syncSourceProxyGroups,
} from "./source-proxy-group";
import { normalizeRuleModelFromConfig } from "@subboost/core/rules/rule-model";
import { buildGenerateOptionsFromConfig } from "./config-utils";
import type { CustomProxyGroup } from "@subboost/core/types/config";

describe("source-proxy-group", () => {
  it("builds and detects source-bound proxy group identifiers", () => {
    expect(SOURCE_PROXY_GROUP_ID_PREFIX).toBe("source-group:");
    expect(DEFAULT_SOURCE_PROXY_GROUP_EMOJI).toBe("📦");
    expect(buildSourceProxyGroupId(" src-1 ")).toBe("source-group:src-1");

    expect(getSourceIdFromProxyGroup(null)).toBeNull();
    expect(getSourceIdFromProxyGroup(undefined)).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "custom-1" })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "custom-1", sourceId: "   " })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "source-group:   " })).toBeNull();
    expect(getSourceIdFromProxyGroup({ id: "custom-1", sourceId: " src-a " })).toBe("src-a");
    expect(getSourceIdFromProxyGroup({ id: "source-group: src-b " })).toBe("src-b");

    expect(isSourceBoundProxyGroup(null)).toBe(false);
    expect(isSourceBoundProxyGroup(undefined)).toBe(false);
    expect(isSourceBoundProxyGroup({ id: "custom-1" })).toBe(false);
    expect(isSourceBoundProxyGroup({ id: "source-group:" })).toBe(false);
    expect(isSourceBoundProxyGroup({ id: "custom-1", sourceId: "src-a" })).toBe(true);
    expect(isSourceBoundProxyGroup({ id: "source-group:src-b" })).toBe(true);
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
});

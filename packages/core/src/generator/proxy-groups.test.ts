import { describe, expect, it } from "vitest";
import {
  CATEGORY_INFO,
  PROXY_GROUP_MODULES,
  generateProxyGroups,
  generateRuleProviders,
  generateRules,
  getAllGroupNames,
  getGroupTarget,
  getModulesForTemplate,
} from "./proxy-groups";
import type { CustomProxyGroup } from "@subboost/core/types/config";
import type { ParsedNode } from "@subboost/core/types/node";
import { withNodeSourceId } from "@subboost/core/subscription/node-source-state";

function node(name: string): ParsedNode {
  return {
    name,
    type: "ss",
    server: `${name.toLowerCase().replace(/\s+/g, "-")}.example.com`,
    port: 8388,
    cipher: "aes-128-gcm",
    password: "secret",
  } as ParsedNode;
}

function customGroup(id: string, groupType: CustomProxyGroup["groupType"]): CustomProxyGroup {
  return {
    id,
    name: `Custom ${id}`,
    emoji: "C",
    groupType,
    strategy: groupType === "load-balance" ? "round-robin" : undefined,
  };
}

describe("proxy group generator", () => {
  it("uses per-group test URLs only for automatic testing", () => {
    const groups = generateProxyGroups({
      nodes: [node("A")], enabledModules: ["select", "auto", "ai"],
      ruleProviderBaseUrl: "https://local.subboost.test/rules", testUrl: "https://local.subboost.test/default", testInterval: 60,
      proxyGroupAdvanced: { auto: { testUrl: "https://local.subboost.test/auto" }, ai: { testUrl: "https://local.subboost.test/ignored" } },
      customProxyGroups: [
        { ...customGroup("url", "url-test"), advanced: { testUrl: "https://local.subboost.test/custom" } },
        { ...customGroup("filtered", "url-test"), memberSource: "filtered-nodes", advanced: { testUrl: "https://local.subboost.test/filtered" } },
        { ...customGroup("fallback", "fallback"), advanced: { testUrl: "https://local.subboost.test/ignored" } },
      ],
    });
    expect(groups.find((group) => group.name === "⚡ 自动选择")?.url).toBe("https://local.subboost.test/auto");
    expect(groups.find((group) => group.name === "Custom url")?.url).toBe("https://local.subboost.test/custom");
    expect(groups.find((group) => group.name === "Custom filtered")?.url).toBe("https://local.subboost.test/filtered");
    expect(groups.find((group) => group.name === "Custom fallback")?.url).toBe("https://local.subboost.test/default");
    expect(groups.filter((group) => group.type === "select").every((group) => group.url === undefined)).toBe(true);
  });
  it("generates module, custom, advanced-filtered, and provider-backed groups", () => {
    const groups = generateProxyGroups({
      nodes: [node("Node A"), node("Node B")],
      proxyProviderNames: ["remote"],
      enabledModules: ["select", "auto", "ad", "private", "cn", "global", "final", "ai"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [
        customGroup("select", "select"),
        customGroup("url", "url-test"),
        customGroup("fallback", "fallback"),
        {
          ...customGroup("balance", "load-balance"),
          advanced: { includeRegex: "Node A" },
        },
        customGroup("direct", "direct-first"),
        {
          ...customGroup("reject", "reject-first"),
          advanced: { excludedMembers: [{ kind: "node", name: "Node B" }] },
        },
      ],
    });

    expect(groups.find((group) => group.name === "Custom url")).toMatchObject({
      type: "url-test",
      use: ["remote"],
      lazy: false,
    });
    expect(groups.find((group) => group.name === "Custom fallback")).toMatchObject({ type: "fallback" });
    expect(groups.find((group) => group.name === "Custom balance")).toMatchObject({
      type: "load-balance",
      proxies: ["Node A"],
      strategy: "round-robin",
      url: "https://probe.example.com/204",
      interval: 120,
    });
    expect(groups.find((group) => group.name === "Custom direct")?.proxies?.[0]).toBe("DIRECT");
    const rejectProxies = groups.find((group) => group.name === "Custom reject")?.proxies ?? [];
    expect(rejectProxies.slice(0, 2)).toEqual(["REJECT", "DIRECT"]);
    expect(rejectProxies).not.toContain("Node B");
    expect(groups.find((group) => group.name.includes("节点选择"))).toMatchObject({
      type: "select",
      use: ["remote"],
    });
  });

  it("generates providers and template metadata helpers", () => {
    const providers = generateRuleProviders({
      nodes: [node("Node A")],
      enabledModules: ["cn"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      experimentalCnUseCnRuleSet: true,
      builtinRuleEdits: { "module:cn:geolocation-cn": { enabled: false } },
      customProxyGroups: [customGroup("custom", "select")],
      customRuleSets: [
        {
          id: "custom-rule",
          name: "Custom rule",
          behavior: "domain",
          path: "https://rules.example.com/custom.mrs",
          target: "Custom custom",
        },
      ],
    });

    expect(providers["cn-ip"]).toMatchObject({
      url: "https://rules.example.com/geoip/cn.mrs",
      behavior: "ipcidr",
    });
    expect(providers.cn).toMatchObject({
      url: "https://rules.example.com/geosite/cn.mrs",
    });
    expect(providers["custom-rule"]).toMatchObject({
      url: "https://rules.example.com/custom.mrs",
    });
    expect(getModulesForTemplate("minimal")).toContain("final");
    expect(getModulesForTemplate("standard")).toEqual([
      "select",
      "auto",
      "ad",
      "private",
      "cn",
      "global",
      "ai",
      "youtube",
      "google",
      "microsoft",
      "apple",
      "github",
      "telegram",
      "tiktok",
      "netflix",
      "final",
    ]);
    expect(getModulesForTemplate("full")).toContain("tiktok");
    expect(getModulesForTemplate("full")).not.toContain("adult");
    expect(getGroupTarget("missing")).toContain("节点选择");
    expect(getAllGroupNames(["select"], [customGroup("custom", "select")])).toContain("Custom custom");
  });

  it("organizes AI, media, and TikTok modules and orders TikTok before social-other", () => {
    expect(CATEGORY_INFO).toEqual({
      core: { name: "核心组", order: 0 },
      ai: { name: "AI 服务", order: 1 },
      service: { name: "常用服务", order: 2 },
      social: { name: "社交通讯", order: 3 },
      media: { name: "流媒体", order: 4 },
      game: { name: "游戏平台", order: 5 },
      tech: { name: "技术服务", order: 6 },
      finance: { name: "金融服务", order: 7 },
      other: { name: "其他", order: 8 },
      custom: { name: "自定义分组", order: 9 },
    });

    const byId = new Map(PROXY_GROUP_MODULES.map((mod) => [mod.id, mod]));
    expect(byId.get("ai")?.category).toBe("ai");
    expect(byId.get("gemini")?.category).toBe("ai");
    expect(byId.get("youtube")?.category).toBe("media");
    expect(byId.get("cn")?.rules.some((rule) => rule.id === "google@cn")).toBe(false);
    expect(byId.get("tiktok")).toEqual({
      id: "tiktok",
      name: "🎵 TikTok",
      emoji: "🎵",
      category: "social",
      description: "TikTok 短视频与直播",
      groupType: "select",
      rules: [{ id: "tiktok", name: "TikTok", behavior: "domain", path: "geosite/tiktok.mrs" }],
    });
    expect(byId.get("social-other")?.description).toBe("Line、Reddit、LinkedIn 等");
    expect(byId.get("social-other")?.rules.some((rule) => rule.id === "tiktok")).toBe(false);
    expect(byId.get("streaming-west")?.description).toBe("HBO、Hulu、Prime Video、Spotify、Twitch");

    const groups = generateProxyGroups({
      nodes: [node("Node A")],
      enabledModules: ["discord", "tiktok", "social-other"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
    });
    expect(groups.map((group) => group.name)).toEqual(["🎙️ Discord", "🎵 TikTok", "💬 其他社交"]);
  });

  it("applies built-in group type overrides and explicitly added members", () => {
    const groups = generateProxyGroups({
      nodes: [node("Node A"), node("Node B")],
      enabledModules: ["select", "auto", "ai"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      proxyGroupAdvanced: {
        ai: {
          groupType: "fallback",
          extraMembers: [{ kind: "direct" }],
          memberOrder: [{ kind: "direct" }, { kind: "node", name: "Node B" }],
        },
      },
    });

    expect(groups.find((group) => group.name.includes("AI"))).toMatchObject({
      type: "fallback",
      proxies: ["DIRECT", "Node B", "Node A"],
      url: "https://probe.example.com/204",
      interval: 120,
    });
  });

  it("defaults ordinary custom groups to node-only members without adding them to node select", () => {
    const groups = generateProxyGroups({
      nodes: [node("Node A"), node("Node B")],
      enabledModules: ["select", "auto"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [
        customGroup("one", "select"),
        customGroup("two", "select"),
        customGroup("direct", "direct-first"),
        customGroup("reject", "reject-first"),
      ],
    });

    expect(groups.find((group) => group.name === "🚀 节点选择")?.proxies).toEqual([
      "⚡ 自动选择",
      "DIRECT",
      "REJECT",
      "Node A",
      "Node B",
    ]);
    expect(groups.find((group) => group.name === "Custom one")?.proxies).toEqual([
      "DIRECT",
      "REJECT",
      "Node A",
      "Node B",
    ]);
    expect(groups.find((group) => group.name === "Custom two")?.proxies).toEqual([
      "DIRECT",
      "REJECT",
      "Node A",
      "Node B",
    ]);
    expect(groups.find((group) => group.name === "Custom direct")?.proxies).toEqual([
      "DIRECT",
      "REJECT",
      "Node A",
      "Node B",
    ]);
    expect(groups.find((group) => group.name === "Custom reject")?.proxies).toEqual([
      "REJECT",
      "DIRECT",
      "Node A",
      "Node B",
    ]);
  });

  it("keeps filtered-node custom groups node-scoped while exposing them as non-select policy members", () => {
    const groups = generateProxyGroups({
      nodes: [node("Node A"), node("Node B"), node("Filtered")],
      proxyProviderNames: ["remote"],
      enabledModules: ["select", "auto", "private"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [
        {
          id: "filtered",
          name: "Filtered Group",
          emoji: "",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "select",
          advanced: { includeRegex: "Node A|Filtered" },
        },
        { ...customGroup("normal", "select"), includeInGroupMembers: true },
      ],
    });

    expect(groups[0]?.name).toBe("Filtered Group");
    expect(groups.find((group) => group.name === "Filtered Group")?.proxies).toEqual([
      "DIRECT",
      "REJECT",
      "Node A",
      "Filtered",
    ]);
    expect(groups.find((group) => group.name === "Filtered Group")).not.toHaveProperty("use");
    expect(groups.find((group) => group.name === "Filtered Group")?.proxies).not.toContain("Custom normal");
    expect(groups.find((group) => group.name === "Filtered Group")?.proxies).not.toContain("🚀 节点选择");
    expect(groups.find((group) => group.name === "Custom normal")?.proxies).not.toContain("Filtered Group");
    expect(groups.find((group) => group.name === "Custom normal")?.proxies).not.toContain("🚀 节点选择");
    expect(groups.find((group) => group.name === "Custom normal")?.proxies).not.toContain("Custom normal");
    expect(groups.find((group) => group.name === "Custom normal")).toMatchObject({ use: ["remote"] });
    expect(groups.find((group) => group.name === "🚀 节点选择")?.proxies).not.toContain("Filtered Group");
    expect(groups.find((group) => group.name === "🚀 节点选择")?.proxies).not.toContain("Custom normal");
    expect(groups.find((group) => group.name === "🏠 私有网络")?.proxies?.slice(0, 5)).toEqual([
      "DIRECT",
      "REJECT",
      "Filtered Group",
      "Custom normal",
      "🚀 节点选择",
    ]);
  });

  it("keeps filtered-node generated group variants node-scoped and appends inline custom groups without an insert point", () => {
    const groups = generateProxyGroups({
      nodes: [node("Node A"), node("Node B")],
      proxyProviderNames: ["remote"],
      enabledModules: ["select"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [
        {
          id: "filtered-url",
          name: "Filtered URL",
          emoji: "",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "url-test",
          advanced: { includeRegex: "Node A" },
        },
        {
          id: "filtered-fallback",
          name: "Filtered Fallback",
          emoji: "",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "fallback",
        },
        {
          id: "filtered-balance",
          name: "Filtered Balance",
          emoji: "",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "load-balance",
        },
        customGroup("inline", "select"),
      ],
    });

    expect(groups.slice(0, 3).map((group) => group.name)).toEqual([
      "Filtered URL",
      "Filtered Fallback",
      "Filtered Balance",
    ]);
    expect(groups.find((group) => group.name === "Filtered URL")).toMatchObject({
      type: "url-test",
      proxies: ["Node A"],
    });
    expect(groups.find((group) => group.name === "Filtered URL")).not.toHaveProperty("use");
    expect(groups.find((group) => group.name === "Filtered Fallback")).toMatchObject({
      type: "fallback",
      proxies: ["Node A", "Node B"],
    });
    expect(groups.find((group) => group.name === "Filtered Fallback")).not.toHaveProperty("use");
    expect(groups.find((group) => group.name === "Filtered Balance")).toMatchObject({
      type: "load-balance",
      strategy: "consistent-hashing",
      proxies: ["Node A", "Node B"],
    });
    expect(groups.find((group) => group.name === "Filtered Balance")).not.toHaveProperty("use");
    expect(groups.at(-1)).toMatchObject({ name: "Custom inline", use: ["remote"] });
  });

  it("omits disabled custom groups from groups, providers, names, and custom rules", () => {
    const disabledGroup = { ...customGroup("disabled", "select"), enabled: false };
    const groups = generateProxyGroups({
      nodes: [node("Node A")],
      enabledModules: ["select"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [disabledGroup],
    });
    const providers = generateRuleProviders({
      nodes: [node("Node A")],
      enabledModules: [],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [disabledGroup],
      customRuleSets: [
        {
          id: "disabled-rule",
          name: "Disabled rule",
          behavior: "domain",
          path: "geosite/disabled.mrs",
          target: { kind: "custom", id: "disabled" },
        },
      ],
    });
    const rules = generateRules({
      enabledModules: [],
      customRules: [
        {
          id: "disabled-manual",
          type: "DOMAIN",
          value: "disabled.example",
          target: { kind: "custom", id: "disabled" },
        },
      ],
      customRuleSets: [
        {
          id: "disabled-rule",
          name: "Disabled rule",
          behavior: "domain",
          path: "geosite/disabled.mrs",
          target: { kind: "custom", id: "disabled" },
        },
      ],
      customProxyGroups: [disabledGroup],
      availablePolicyTargets: ["DIRECT"],
      fallbackPolicyTarget: "DIRECT",
    });

    expect(groups.some((group) => group.name === "Custom disabled")).toBe(false);
    expect(getAllGroupNames(["select"], [disabledGroup])).not.toContain("Custom disabled");
    expect(providers["disabled-rule"]).toBeUndefined();
    expect(rules).toEqual(["MATCH,DIRECT"]);
  });

  it("covers provider target guards and module group type overrides", () => {
    const disabledByName = { ...customGroup("disabled-name", "select"), enabled: false };
    const groups = generateProxyGroups({
      nodes: [node("Node A"), node("Node B")],
      proxyProviderNames: ["remote"],
      enabledModules: ["select", "auto", "ai", "private", "cn", "global", "final"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [
        disabledByName,
        {
          id: "blank-name",
          name: "" as never,
          emoji: "",
          includeInGroupMembers: true,
          groupType: "select",
        },
      ],
      proxyGroupAdvanced: {
        auto: { groupType: "load-balance", strategy: "round-robin" },
        ai: { groupType: "url-test", regions: ["other"] },
        private: { groupType: "direct-first", extraMembers: [{ kind: "node", name: "Node B" }] },
        cn: { groupType: "reject-first" },
      },
    });
    const providers = generateRuleProviders({
      nodes: [node("Node A")],
      enabledModules: ["cn"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 120,
      customProxyGroups: [disabledByName],
      customRuleSets: [
        {
          id: "skip-by-name",
          name: "Skip",
          behavior: "domain",
          path: "geosite/skip.mrs",
          target: "Custom disabled-name",
        },
        {
          id: "relative-path",
          name: "Relative",
          behavior: "domain",
          path: "geosite/relative.mrs",
          target: "DIRECT",
        },
        {
          id: "relative-path",
          name: "Duplicate",
          behavior: "domain",
          path: "geosite/duplicate.mrs",
          target: "DIRECT",
        },
        {
          id: "",
          name: "Missing id",
          behavior: "domain",
          path: "geosite/missing.mrs",
          target: "DIRECT",
        },
      ],
    });

    expect(groups.find((group) => group.name === "⚡ 自动选择")).toMatchObject({
      type: "load-balance",
      strategy: "round-robin",
    });
    expect(groups.find((group) => group.name.includes("AI"))).toMatchObject({
      type: "url-test",
      proxies: ["Node A", "Node B"],
      use: ["remote"],
    });
    expect(groups.find((group) => group.name === "🏠 私有网络")?.proxies?.slice(0, 2)).toEqual(["DIRECT", "REJECT"]);
    expect(groups.find((group) => group.name === "🔒 国内服务")?.proxies?.slice(0, 2)).toEqual(["REJECT", "DIRECT"]);
    expect(providers["skip-by-name"]).toBeUndefined();
    expect(providers["relative-path"]).toMatchObject({
      url: "https://rules.example.com/geosite/relative.mrs",
    });
  });

  it("builds groups without providers while keeping info nodes out of testable groups", () => {
    const groups = generateProxyGroups({
      nodes: [node("余额 | 10GB"), node("Korea Node"), node("US Node")],
      enabledModules: ["auto", "ai", "private", "global", "final"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 60,
      customProxyGroups: [
        {
          id: "direct-local",
          name: "Direct Local",
          emoji: "",
          includeInGroupMembers: true,
          groupType: "direct-first",
          advanced: { memberOrder: [{ kind: "direct" }, { kind: "node", name: "US Node" }] },
        },
        {
          id: "reject-local",
          name: "Reject Local",
          emoji: "",
          includeInGroupMembers: true,
          groupType: "reject-first",
        },
        {
          id: "filtered-reject",
          name: "Filtered Reject",
          emoji: "",
          memberSource: "filtered-nodes",
          groupType: "reject-first",
          advanced: { includeRegex: "Korea|余额" },
        },
      ],
      proxyGroupAdvanced: {
        ai: {
          groupType: "select",
          extraMembers: [{ kind: "custom", id: "direct-local" }],
          excludedMembers: [{ kind: "node", name: "US Node" }],
        },
      },
    });

    const auto = groups.find((group) => group.name === "⚡ 自动选择");
    const ai = groups.find((group) => group.name.includes("AI"));
    const directLocal = groups.find((group) => group.name === "Direct Local");
    const rejectLocal = groups.find((group) => group.name === "Reject Local");
    const filteredReject = groups.find((group) => group.name === "Filtered Reject");

    expect(auto).toMatchObject({
      type: "url-test",
      proxies: ["Korea Node", "US Node"],
      url: "https://probe.example.com/204",
      interval: 60,
    });
    expect(auto).not.toHaveProperty("use");
    expect(auto?.proxies).not.toContain("余额 | 10GB");
    expect(ai?.proxies).toContain("Direct Local");
    expect(ai?.proxies).not.toContain("US Node");
    expect(directLocal?.proxies?.slice(0, 2)).toEqual(["DIRECT", "US Node"]);
    expect(directLocal?.proxies).not.toContain("Direct Local");
    expect(rejectLocal?.proxies?.slice(0, 2)).toEqual(["REJECT", "DIRECT"]);
    expect(filteredReject?.proxies).toEqual(["REJECT", "DIRECT", "Korea Node"]);
    expect(groups.find((group) => group.name === "🐟 漏网之鱼")?.proxies).toContain("Direct Local");
  });

  it("scopes source-bound groups to their source nodes/provider and exposes them in select and custom groups", () => {
    const nodes = [
      withNodeSourceId(node("余额 | 50GB"), "src-a"),
      withNodeSourceId(node("A-HK"), "src-a"),
      withNodeSourceId(node("A-SG"), "src-a"),
      withNodeSourceId(node("B-US"), "src-b"),
    ];

    const groups = generateProxyGroups({
      nodes,
      proxyProviderNames: ["url_src-b", "url_other"],
      enabledModules: ["select", "auto", "ai"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 90,
      customProxyGroups: [
        {
          id: "source-group:src-a",
          sourceId: "src-a",
          name: "📦 机场A",
          emoji: "📦",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "select",
          advanced: { sourceIds: ["src-b"] },
        },
        {
          id: "source-group:src-b",
          sourceId: "src-b",
          name: "📦 机场B",
          emoji: "📦",
          includeInGroupMembers: true,
          groupType: "url-test",
          advanced: { testUrl: "https://probe.example.com/b" },
        },
        {
          id: "source-group:hidden",
          sourceId: "src-a",
          name: "📦 隐藏源组",
          emoji: "📦",
          includeInGroupMembers: false,
          groupType: "direct-first",
        },
        customGroup("routing", "select"),
      ],
    });

    expect(groups.slice(0, 3).map((group) => group.name)).toEqual(["📦 机场A", "📦 机场B", "📦 隐藏源组"]);

    const groupA = groups.find((group) => group.name === "📦 机场A");
    expect(groupA).toEqual({
      name: "📦 机场A",
      type: "select",
      proxies: ["A-HK", "A-SG", "DIRECT", "REJECT"],
    });

    const groupB = groups.find((group) => group.name === "📦 机场B");
    expect(groupB).toEqual({
      name: "📦 机场B",
      type: "url-test",
      proxies: ["B-US"],
      use: ["url_src-b"],
      url: "https://probe.example.com/b",
      interval: 90,
      lazy: false,
    });

    const hiddenSourceGroup = groups.find((group) => group.name === "📦 隐藏源组");
    expect(hiddenSourceGroup).toEqual({
      name: "📦 隐藏源组",
      type: "select",
      proxies: ["DIRECT", "REJECT", "A-HK", "A-SG"],
    });

    expect(groups.find((group) => group.name === "🚀 节点选择")?.proxies).toEqual([
      "⚡ 自动选择",
      "📦 机场A",
      "📦 机场B",
      "DIRECT",
      "REJECT",
      "余额 | 50GB",
      "A-HK",
      "A-SG",
      "B-US",
    ]);

    expect(groups.find((group) => group.name === "Custom routing")?.proxies).toEqual([
      "DIRECT",
      "REJECT",
      "📦 机场A",
      "📦 机场B",
      "A-HK",
      "A-SG",
      "B-US",
    ]);

    expect(groups.find((group) => group.name.includes("AI"))?.proxies).toEqual([
      "🚀 节点选择",
      "⚡ 自动选择",
      "DIRECT",
      "REJECT",
      "📦 机场A",
      "📦 机场B",
      "A-HK",
      "A-SG",
      "B-US",
    ]);
  });

  it("supports fallback, load-balance, and reject-first variants on source-bound groups", () => {
    const nodes = [withNodeSourceId(node("S-1"), "src/1"), withNodeSourceId(node("Other"), "src-2")];
    const groups = generateProxyGroups({
      nodes,
      proxyProviderNames: ["url_src_1"],
      enabledModules: ["select"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 60,
      customProxyGroups: [
        {
          id: "source-group:fb",
          sourceId: "src/1",
          name: "📦 故障转移源",
          emoji: "📦",
          includeInGroupMembers: true,
          groupType: "fallback",
        },
        {
          id: "source-group:lb-default",
          sourceId: "src/1",
          name: "📦 均衡默认源",
          emoji: "📦",
          includeInGroupMembers: true,
          groupType: "load-balance",
        },
        {
          id: "source-group:lb-rr",
          sourceId: "src/1",
          name: "📦 均衡轮询源",
          emoji: "📦",
          includeInGroupMembers: true,
          groupType: "load-balance",
          strategy: "round-robin",
        },
        {
          id: "source-group:reject",
          sourceId: "src/1",
          name: "📦 拒绝优先源",
          emoji: "📦",
          includeInGroupMembers: true,
          groupType: "reject-first",
        },
      ],
    });

    expect(groups.find((group) => group.name === "📦 故障转移源")).toEqual({
      name: "📦 故障转移源",
      type: "fallback",
      proxies: ["S-1"],
      use: ["url_src_1"],
      url: "https://probe.example.com/204",
      interval: 60,
    });
    expect(groups.find((group) => group.name === "📦 均衡默认源")).toMatchObject({
      type: "load-balance",
      proxies: ["S-1"],
      use: ["url_src_1"],
      strategy: "consistent-hashing",
    });
    expect(groups.find((group) => group.name === "📦 均衡轮询源")).toMatchObject({
      type: "load-balance",
      proxies: ["S-1"],
      use: ["url_src_1"],
      strategy: "round-robin",
    });
    expect(groups.find((group) => group.name === "📦 拒绝优先源")).toEqual({
      name: "📦 拒绝优先源",
      type: "select",
      proxies: ["REJECT", "DIRECT", "S-1"],
      use: ["url_src_1"],
    });
  });

  it("activates logic-referenced rule providers targeting source-bound groups and handles edge metadata helpers", () => {
    const sourceGroup: CustomProxyGroup = {
      id: "source-group:src-a",
      sourceId: "src-a",
      name: "📦 机场A",
      emoji: "📦",
      includeInGroupMembers: true,
      groupType: "select",
    };
    const disabledGroup: CustomProxyGroup = {
      id: "disabled-target",
      name: "Disabled",
      emoji: "",
      enabled: false,
      groupType: "select",
    };

    const groups = generateProxyGroups({
      nodes: [node("Node A")],
      enabledModules: ["auto"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 60,
      proxyGroupAdvanced: {
        auto: { groupType: "load-balance" },
      },
      customProxyGroups: [
        {
          id: "source-group:non-string-name",
          sourceId: "src-a",
          name: null as never,
          emoji: "",
          includeInGroupMembers: true,
          groupType: "url-test",
        },
        {
          id: "inline-lb-default",
          name: "Inline LB Default",
          emoji: "",
          groupType: "load-balance",
        },
      ],
    });
    expect(groups.find((group) => group.name === "⚡ 自动选择")?.strategy).toBe("consistent-hashing");
    expect(groups.find((group) => group.name === "Inline LB Default")?.strategy).toBe("consistent-hashing");

    const providers = generateRuleProviders({
      nodes: [node("Node A")],
      availablePolicyTargets: ["DIRECT"],
      enabledModules: [],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 60,
      customProxyGroups: [sourceGroup, disabledGroup],
      customRules: [
        {
          id: "logic-ref",
          type: "AND",
          value: "((RULE-SET,openai),(RULE-SET,cn),(RULE-SET,text-set))",
          target: { kind: "custom", id: "source-group:src-a" },
        },
      ],
      customRuleSets: [
        {
          id: "text-set",
          name: "Text Set",
          behavior: "classical",
          format: "text",
          path: "https://rules.example.com/list.txt",
          target: { kind: "custom", id: "disabled-target" },
        },
      ],
    });

    expect(providers.openai).toMatchObject({
      url: "https://rules.example.com/geosite/openai.mrs",
      format: "mrs",
    });
    expect(providers.cn).toMatchObject({
      url: "https://rules.example.com/geosite/cn.mrs",
    });
    expect(providers["text-set"]).toMatchObject({
      path: "./ruleset/text-set.txt",
      format: "text",
    });
    expect(getGroupTarget("select")).toBe("🚀 节点选择");
    expect(getAllGroupNames(["select"])).toEqual(["🚀 节点选择"]);
  });

  it("orders source-bound groups and nodes per group by sourceOrder with and without sourceIds filters", () => {
    const nodes = [
      withNodeSourceId(node("A-1"), "src-a"),
      withNodeSourceId(node("A-2"), "src-a"),
      withNodeSourceId(node("B-1"), "src-b"),
      withNodeSourceId(withNodeSourceId(node("BC-Multi"), "src-b"), "src-c"),
      withNodeSourceId(node("C-1"), "src-c"),
    ];
    const customProxyGroups: CustomProxyGroup[] = [
      {
        id: "source-group:src-a",
        sourceId: "src-a",
        name: "📦 源A",
        emoji: "📦",
        includeInGroupMembers: true,
        groupType: "select",
      },
      {
        id: "source-group:src-b",
        sourceId: "src-b",
        name: "📦 源B",
        emoji: "📦",
        includeInGroupMembers: true,
        groupType: "select",
      },
      {
        id: "source-group:src-c",
        sourceId: "src-c",
        name: "📦 源C",
        emoji: "📦",
        includeInGroupMembers: true,
        groupType: "select",
      },
      {
        id: "manual",
        name: "Manual Group",
        emoji: "",
        includeInGroupMembers: true,
        groupType: "select",
      },
    ];

    const groups = generateProxyGroups({
      nodes,
      enabledModules: ["select", "auto", "ai", "youtube"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 60,
      customProxyGroups,
      proxyGroupAdvanced: {
        select: {
          sourceOrder: ["src-c", "src-b", "src-a"],
        },
        ai: {
          sourceOrder: ["src-b", "src-a", "src-c"],
          sourceIds: ["src-a", "src-c"],
        },
        youtube: {
          sourceOrder: ["src-b", "src-c", "src-a"],
        },
      },
    });

    expect(groups.find((group) => group.name === "🚀 节点选择")?.proxies).toEqual([
      "⚡ 自动选择",
      "📦 源C",
      "📦 源B",
      "📦 源A",
      "DIRECT",
      "REJECT",
      "BC-Multi",
      "C-1",
      "B-1",
      "A-1",
      "A-2",
    ]);

    expect(groups.find((group) => group.name.includes("AI"))?.proxies).toEqual([
      "🚀 节点选择",
      "⚡ 自动选择",
      "DIRECT",
      "REJECT",
      "📦 源B",
      "📦 源A",
      "📦 源C",
      "Manual Group",
      "A-1",
      "A-2",
      "BC-Multi",
      "C-1",
    ]);

    expect(groups.find((group) => group.name === "📹 油管视频")?.proxies).toEqual([
      "🚀 节点选择",
      "⚡ 自动选择",
      "DIRECT",
      "REJECT",
      "📦 源B",
      "📦 源C",
      "📦 源A",
      "Manual Group",
      "B-1",
      "BC-Multi",
      "C-1",
      "A-1",
      "A-2",
    ]);
  });

  it("generates per-source region sub-groups without provider use, guards empty auto groups with DIRECT, and nests region sub-groups in standalone groups", () => {
    const nodes = [
      withNodeSourceId(node("余额 | 100GB | US"), "src-a"),
      withNodeSourceId(node("🇺🇸 US-01"), "src-a"),
      withNodeSourceId(node("🇭🇰 HK-01"), "src-a"),
      withNodeSourceId(node("Relay-01"), "src-a"),
      withNodeSourceId(node("🇺🇸 Other-US"), "src-b"),
    ];

    const groups = generateProxyGroups({
      nodes,
      proxyProviderNames: ["url_src-a", "url_src-c"],
      enabledModules: ["select", "ai"],
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://probe.example.com/204",
      testInterval: 60,
      customProxyGroups: [
        {
          id: "source-group:src-a",
          sourceId: "src-a",
          name: "📦 赔钱",
          emoji: "📦",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "select",
        },
        {
          id: "source-group:src-a-direct",
          sourceId: "src-a",
          name: "📦 赔钱直连优先",
          emoji: "📦",
          includeInGroupMembers: false,
          groupType: "direct-first",
        },
        {
          id: "source-group:src-a-reject",
          sourceId: "src-a",
          name: "📦 赔钱拒绝优先",
          emoji: "📦",
          includeInGroupMembers: false,
          groupType: "reject-first",
        },
        {
          id: "source-region-group:src-a:us",
          sourceId: "src-a",
          sourceRegion: "us",
          name: "🇺🇸 赔钱-美国",
          emoji: "🇺🇸",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "url-test",
        },
        {
          id: "source-region-group:src-a:hk",
          name: "🇭🇰 赔钱-香港",
          emoji: "🇭🇰",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "select",
        },
        {
          id: "source-region-group:src-a:other",
          sourceId: "src-a",
          sourceRegion: "other",
          name: "🌐 赔钱-其他",
          emoji: "🌐",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "direct-first",
        },
        {
          id: "source-region-group:src-a:ru",
          sourceId: "src-a",
          sourceRegion: "ru",
          name: "🇷🇺 赔钱-俄罗斯",
          emoji: "🇷🇺",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "url-test",
        },
        {
          id: "source-region-group:src-a:jp",
          sourceId: "src-a",
          sourceRegion: "jp",
          name: "🇯🇵 赔钱-日本(禁用)",
          emoji: "🇯🇵",
          enabled: false,
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "url-test",
        },
        {
          id: "source-region-group:src-a:blank",
          sourceId: "src-a",
          sourceRegion: "de",
          name: "   " as never,
          emoji: "",
          includeInGroupMembers: false,
          groupType: "reject-first",
        },
        {
          id: "source-region-group:src-b:us",
          sourceId: "src-b",
          sourceRegion: "us",
          name: "🇺🇸 源B-美国",
          emoji: "🇺🇸",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "load-balance",
          advanced: { includeRegex: "NoMatch" },
        },
        {
          id: "source-group:src-empty-no-provider",
          sourceId: "src-empty",
          name: "📦 空源无Provider",
          emoji: "📦",
          includeInGroupMembers: false,
          groupType: "fallback",
        },
        {
          id: "source-group:src-c",
          sourceId: "src-c",
          name: "📦 空源有Provider",
          emoji: "📦",
          includeInGroupMembers: false,
          groupType: "url-test",
        },
      ],
    });

    const mainGroup = groups.find((group) => group.name === "📦 赔钱");
    expect(mainGroup).toEqual({
      name: "📦 赔钱",
      type: "select",
      proxies: [
        "🇺🇸 赔钱-美国",
        "🇭🇰 赔钱-香港",
        "🌐 赔钱-其他",
        "🇷🇺 赔钱-俄罗斯",
        "🇺🇸 US-01",
        "🇭🇰 HK-01",
        "Relay-01",
        "DIRECT",
        "REJECT",
      ],
      use: ["url_src-a"],
    });

    expect(groups.find((group) => group.name === "📦 赔钱直连优先")?.proxies).toEqual([
      "DIRECT",
      "REJECT",
      "🇺🇸 赔钱-美国",
      "🇭🇰 赔钱-香港",
      "🌐 赔钱-其他",
      "🇷🇺 赔钱-俄罗斯",
      "🇺🇸 US-01",
      "🇭🇰 HK-01",
      "Relay-01",
    ]);

    expect(groups.find((group) => group.name === "📦 赔钱拒绝优先")?.proxies).toEqual([
      "REJECT",
      "DIRECT",
      "🇺🇸 赔钱-美国",
      "🇭🇰 赔钱-香港",
      "🌐 赔钱-其他",
      "🇷🇺 赔钱-俄罗斯",
      "🇺🇸 US-01",
      "🇭🇰 HK-01",
      "Relay-01",
    ]);

    const usRegionGroup = groups.find((group) => group.name === "🇺🇸 赔钱-美国");
    expect(usRegionGroup).toEqual({
      name: "🇺🇸 赔钱-美国",
      type: "url-test",
      proxies: ["🇺🇸 US-01"],
      url: "https://probe.example.com/204",
      interval: 60,
      lazy: false,
    });
    expect(usRegionGroup).not.toHaveProperty("use");

    const hkRegionGroup = groups.find((group) => group.name === "🇭🇰 赔钱-香港");
    expect(hkRegionGroup).toEqual({
      name: "🇭🇰 赔钱-香港",
      type: "select",
      proxies: ["🇭🇰 HK-01", "DIRECT", "REJECT"],
    });

    const otherRegionGroup = groups.find((group) => group.name === "🌐 赔钱-其他");
    expect(otherRegionGroup).toEqual({
      name: "🌐 赔钱-其他",
      type: "select",
      proxies: ["DIRECT", "REJECT", "Relay-01"],
    });

    const emptyRegionAutoGroup = groups.find((group) => group.name === "🇷🇺 赔钱-俄罗斯");
    expect(emptyRegionAutoGroup).toEqual({
      name: "🇷🇺 赔钱-俄罗斯",
      type: "url-test",
      proxies: ["DIRECT"],
      url: "https://probe.example.com/204",
      interval: 60,
      lazy: false,
    });

    expect(groups.find((group) => group.name === "🇺🇸 源B-美国")).toMatchObject({
      type: "load-balance",
      proxies: ["DIRECT"],
      strategy: "consistent-hashing",
    });

    expect(groups.find((group) => group.name === "📦 空源无Provider")).toMatchObject({
      type: "fallback",
      proxies: ["DIRECT"],
    });

    expect(groups.find((group) => group.name === "📦 空源有Provider")).toMatchObject({
      type: "url-test",
      proxies: [],
      use: ["url_src-c"],
    });
  });
});

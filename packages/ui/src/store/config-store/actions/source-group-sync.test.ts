import { describe, expect, it } from "vitest";
import type { ConfigState, SubscriptionSource } from "../definitions";
import { initialState } from "../definitions";
import { syncStoreWithSources } from "./source-group-sync";

function buildState(overrides: Partial<ConfigState> = {}): ConfigState {
  return {
    ...structuredClone(initialState),
    ...overrides,
  };
}

function src(overrides: Partial<SubscriptionSource> & { id: string }): SubscriptionSource {
  return {
    type: "url",
    content: "https://example.com/sub",
    ...overrides,
  };
}

describe("syncStoreWithSources", () => {
  it("takes the fast path when no source-bound proxy groups change", () => {
    const state = buildState({
      sources: [
        src({ id: "s1", remark: "主力", standaloneGroup: true }),
        src({ id: "s2", content: "old" }),
      ],
      customProxyGroups: [
        {
          id: "source-group:s1",
          sourceId: "s1",
          name: "📦 主力",
          emoji: "📦",
          memberSource: "filtered-nodes",
          includeInGroupMembers: true,
          groupType: "url-test",
          advanced: { sourceIds: ["s1"], includeRegex: "HK" },
        },
        {
          id: "user-1",
          name: "🧩 用户组",
          emoji: "🧩",
          groupType: "select",
        },
      ],
    });

    const nextSources = [
      src({ id: "s1", content: "https://example.com/updated", remark: "主力", standaloneGroup: true }),
      src({ id: "s2", content: "new" }),
    ];

    const result = syncStoreWithSources(state, nextSources);

    expect(result).toEqual({
      changedGroups: false,
      patch: { sources: nextSources },
    });
  });

  it("creates source-bound groups and avoids colliding with builtin overrides and dialer group names", () => {
    const state = buildState({
      proxyGroupNameOverrides: { ai: "主力" },
      dialerProxyGroups: [
        {
          id: "d1",
          name: "  📦 专线  ",
          type: "select",
          relayNodes: ["DIRECT"],
          targetNodes: [],
        },
      ],
      customProxyGroups: [
        {
          id: "user-1",
          name: "📦 专线 (2)",
          emoji: "📦",
          groupType: "select",
        },
      ],
    });

    const nextSources = [
      src({ id: "s1", remark: "🤖 主力", standaloneGroup: true }),
      src({ id: "s2", remark: "专线", standaloneGroup: true }),
    ];

    const result = syncStoreWithSources(state, nextSources);

    expect(result.changedGroups).toBe(true);
    expect(result.patch.customProxyGroups).toEqual([
      expect.objectContaining({
        id: "source-group:s1",
        sourceId: "s1",
        name: "📦 🤖 主力",
      }),
      expect.objectContaining({
        id: "source-group:s2",
        sourceId: "s2",
        name: "📦 专线 (3)",
      }),
      expect.objectContaining({
        id: "user-1",
        name: "📦 专线 (2)",
      }),
    ]);

    const collideWithBuiltin = syncStoreWithSources(
      buildState({
        proxyGroupNameOverrides: { ai: "📦 主力" },
      }),
      [src({ id: "s1", remark: "主力", standaloneGroup: true })]
    );
    expect(collideWithBuiltin.patch.customProxyGroups?.[0]?.name).toBe("📦 主力 (2)");
  });

  it("backfills missing sourceId on legacy prefix-only source groups instead of taking fast path", () => {
    const state = buildState({
      sources: [src({ id: "s1", remark: "主力", standaloneGroup: true })],
      customProxyGroups: [
        {
          id: "source-group:s1",
          name: "📦 主力",
          emoji: "📦",
          groupType: "select",
        },
      ],
    });

    const result = syncStoreWithSources(state, state.sources);

    expect(result.changedGroups).toBe(true);
    expect(result.patch.customProxyGroups?.[0]).toMatchObject({
      id: "source-group:s1",
      sourceId: "s1",
      name: "📦 主力",
    });
  });

  it("renames legacy string targets across rules, rule sets, builtin edits, and dialer relays including swaps", () => {
    const state = buildState({
      sources: [
        src({ id: "s1", standaloneGroup: true }),
        src({ id: "s2", standaloneGroup: true }),
      ],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 订阅链接 #1", emoji: "📦", groupType: "select" },
        { id: "source-group:s2", sourceId: "s2", name: "📦 订阅链接 #2", emoji: "📦", groupType: "select" },
      ],
      customRules: [
        { id: "r1", type: "DOMAIN-SUFFIX", value: "one.example", target: "📦 订阅链接 #1" },
        { id: "r2", type: "DOMAIN-SUFFIX", value: "two.example", target: "📦 订阅链接 #2" },
        { id: "r3", type: "DOMAIN-SUFFIX", value: "ref.example", target: { kind: "custom", id: "source-group:s1" } },
      ],
      customRuleSets: [
        { id: "rs1", name: "RS1", behavior: "domain", path: "geosite/one.mrs", target: "📦 订阅链接 #1" },
        { id: "rs2", name: "RS2", behavior: "domain", path: "geosite/two.mrs", target: "DIRECT" },
      ],
      builtinRuleEdits: {
        "module:ai:openai": { target: "📦 订阅链接 #1" },
        "module:ai:anthropic": { target: "📦 订阅链接 #2", enabled: false },
        "module:google:google": { enabled: false },
      },
      dialerProxyGroups: [
        {
          id: "d1",
          name: "RelaySwap",
          type: "select",
          relayNodes: ["  📦 订阅链接 #1  ", "📦 订阅链接 #2", "DIRECT"],
          targetNodes: ["Node A"],
        },
        {
          id: "d2",
          name: "RelayUnchanged",
          type: "select",
          relayNodes: ["DIRECT"],
          targetNodes: [],
        },
      ],
    });

    const swappedSources = [
      src({ id: "s2", standaloneGroup: true }),
      src({ id: "s1", standaloneGroup: true }),
    ];

    const swapped = syncStoreWithSources(state, swappedSources);

    expect(swapped.changedGroups).toBe(true);
    expect(swapped.patch.customRules).toEqual([
      expect.objectContaining({ id: "r1", target: "📦 订阅链接 #2" }),
      expect.objectContaining({ id: "r2", target: "📦 订阅链接 #1" }),
      expect.objectContaining({ id: "r3", target: { kind: "custom", id: "source-group:s1" } }),
    ]);
    expect(swapped.patch.customRuleSets).toEqual([
      expect.objectContaining({ id: "rs1", target: "📦 订阅链接 #2" }),
      expect.objectContaining({ id: "rs2", target: "DIRECT" }),
    ]);
    expect(swapped.patch.builtinRuleEdits).toEqual({
      "module:ai:openai": { target: "📦 订阅链接 #2" },
      "module:ai:anthropic": { target: "📦 订阅链接 #1", enabled: false },
      "module:google:google": { enabled: false },
    });
    expect(swapped.patch.dialerProxyGroups).toEqual([
      expect.objectContaining({
        id: "d1",
        relayNodes: ["📦 订阅链接 #2", "📦 订阅链接 #1", "DIRECT"],
        targetNodes: ["Node A"],
      }),
      expect.objectContaining({
        id: "d2",
        relayNodes: ["DIRECT"],
      }),
    ]);

    const dedupState = buildState({
      sources: [src({ id: "s1", remark: "旧备注", standaloneGroup: true })],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 旧备注", emoji: "📦", groupType: "select" },
      ],
      builtinRuleEdits: {
        "module:google:google": { enabled: false },
      },
      dialerProxyGroups: [
        {
          id: "d-dedup",
          name: "RelayDedup",
          type: "select",
          relayNodes: ["📦 旧备注", "📦 新备注"],
          targetNodes: [],
        },
      ],
    });
    const deduped = syncStoreWithSources(dedupState, [
      src({ id: "s1", remark: "新备注", standaloneGroup: true }),
    ]);
    expect(deduped.patch.builtinRuleEdits).toBe(dedupState.builtinRuleEdits);
    expect(deduped.patch.dialerProxyGroups?.[0]?.relayNodes).toEqual(["📦 新备注"]);
  });

  it("cleans up rules, listeners, advanced member refs, dialer relays, and ruleOrder when source groups are removed", () => {
    const state = buildState({
      sources: [
        src({ id: "s1", standaloneGroup: true }),
        src({ id: "s2", standaloneGroup: true }),
        src({ id: "s3", standaloneGroup: true }),
      ],
      nodes: [{ name: "KeepNode", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" } as any],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 订阅链接 #1", emoji: "📦", groupType: "select" },
        { id: "source-group:s2", sourceId: "s2", name: "📦 订阅链接 #2", emoji: "📦", groupType: "select" },
        { id: "source-group:s3", sourceId: "s3", name: "📦 订阅链接 #3", emoji: "📦", groupType: "select" },
        {
          id: "user-with-only-removed-member",
          name: "🧩 仅含已删成员",
          emoji: "🧩",
          groupType: "select",
          advanced: {
            extraMembers: [{ kind: "custom", id: "source-group:s1" }],
            excludedMembers: [{ kind: "custom", id: "source-group:s1" }],
            memberOrder: [{ kind: "custom", id: "source-group:s1" }],
          },
        },
        {
          id: "user-with-mixed-members",
          name: "🧩 混合成员",
          emoji: "🧩",
          groupType: "select",
          advanced: {
            includeRegex: "HK",
            extraMembers: [{ kind: "custom", id: "source-group:s1" }, { kind: "direct" }],
            excludedMembers: [{ kind: "custom", id: "source-group:s1" }, { kind: "reject" }],
            memberOrder: [{ kind: "custom", id: "source-group:s1" }, { kind: "custom", id: "source-group:s2" }],
          },
        },
        {
          id: "user-no-advanced",
          name: "🧩 无高级配置",
          emoji: "🧩",
          groupType: "select",
        },
      ],
      customRules: [
        { id: "r-s1-ref", type: "DOMAIN-SUFFIX", value: "s1-ref.example", target: { kind: "custom", id: "source-group:s1" } },
        { id: "r-s1-str", type: "DOMAIN-SUFFIX", value: "s1-str.example", target: "📦 订阅链接 #1" },
        { id: "r-s2-str", type: "DOMAIN-SUFFIX", value: "s2-str.example", target: "📦 订阅链接 #2" },
        { id: "r-keep", type: "DOMAIN-SUFFIX", value: "keep.example", target: "DIRECT" },
      ],
      customRuleSets: [
        { id: "rs-s1", name: "S1", behavior: "domain", path: "geosite/s1.mrs", target: { kind: "custom", id: "source-group:s1" } },
        { id: "rs-s2", name: "S2", behavior: "domain", path: "geosite/s2.mrs", target: "📦 订阅链接 #2" },
      ],
      builtinRuleEdits: {
        "module:ai:openai": { target: { kind: "custom", id: "source-group:s1" } },
        "module:ai:anthropic": { target: "📦 订阅链接 #1", enabled: false },
        "module:google:google": { target: "📦 订阅链接 #2" },
      },
      groupListeners: [
        { id: "gl-s1", target: { kind: "custom", id: "source-group:s1" }, port: 7891 },
        { id: "gl-s2", target: { kind: "custom", id: "source-group:s2" }, port: 7892 },
        { id: "gl-mod", target: { kind: "module", id: "auto" }, port: 7893 },
      ],
      proxyGroupAdvanced: {
        select: {
          extraMembers: [{ kind: "custom", id: "source-group:s1" }],
        },
        auto: {
          includeRegex: "JP",
          extraMembers: [{ kind: "direct" }],
          excludedMembers: [{ kind: "custom", id: "source-group:s1" }, { kind: "reject" }],
          memberOrder: [{ kind: "custom", id: "source-group:s1" }, { kind: "custom", id: "source-group:s2" }],
        },
        ai: {
          includeRegex: "US",
        },
        youtube: {},
      },
      dialerProxyGroups: [
        {
          id: "d1",
          name: "Relay",
          type: "select",
          relayNodes: ["DIRECT", "📦 订阅链接 #1", "📦 订阅链接 #2", "KeepNode"],
          targetNodes: ["KeepNode"],
        },
      ],
      ruleOrder: [
        "custom-rule:r-s1-ref",
        "custom-rule:r-s1-str",
        "custom-rule:r-s2-str",
        "custom-rule:r-keep",
      ],
    });

    const result = syncStoreWithSources(state, [
      src({ id: "s2", standaloneGroup: true }),
      src({ id: "s3", standaloneGroup: true }),
    ]);

    expect(result.changedGroups).toBe(true);
    expect(result.patch.customRules).toEqual([
      expect.objectContaining({ id: "r-s2-str", target: "📦 订阅链接 #1" }),
      expect.objectContaining({ id: "r-keep", target: "DIRECT" }),
    ]);
    expect(result.patch.customRuleSets).toEqual([
      expect.objectContaining({ id: "rs-s2", target: "📦 订阅链接 #1" }),
    ]);
    expect(result.patch.builtinRuleEdits).toEqual({
      "module:ai:anthropic": { enabled: false },
      "module:google:google": { target: "📦 订阅链接 #1" },
    });
    expect(result.patch.groupListeners).toEqual([
      { id: "gl-s2", target: { kind: "custom", id: "source-group:s2" }, port: 7892 },
      { id: "gl-mod", target: { kind: "module", id: "auto" }, port: 7893 },
    ]);
    expect(result.patch.proxyGroupAdvanced).toEqual({
      auto: {
        includeRegex: "JP",
        extraMembers: [{ kind: "direct" }],
        excludedMembers: [{ kind: "reject" }],
        memberOrder: [{ kind: "custom", id: "source-group:s2" }],
      },
      ai: {
        includeRegex: "US",
      },
      youtube: {},
    });
    expect(result.patch.customProxyGroups).toEqual([
      expect.objectContaining({ id: "source-group:s2", name: "📦 订阅链接 #1" }),
      expect.objectContaining({ id: "source-group:s3", name: "📦 订阅链接 #2" }),
      {
        id: "user-with-only-removed-member",
        name: "🧩 仅含已删成员",
        emoji: "🧩",
        groupType: "select",
      },
      {
        id: "user-with-mixed-members",
        name: "🧩 混合成员",
        emoji: "🧩",
        groupType: "select",
        advanced: {
          includeRegex: "HK",
          extraMembers: [{ kind: "direct" }],
          excludedMembers: [{ kind: "reject" }],
          memberOrder: [{ kind: "custom", id: "source-group:s2" }],
        },
      },
      {
        id: "user-no-advanced",
        name: "🧩 无高级配置",
        emoji: "🧩",
        groupType: "select",
      },
    ]);
    expect(result.patch.dialerProxyGroups).toEqual([
      expect.objectContaining({
        id: "d1",
        relayNodes: ["DIRECT", "📦 订阅链接 #1", "KeepNode"],
        targetNodes: ["KeepNode"],
      }),
    ]);
    expect(result.patch.ruleOrder).not.toContain("custom-rule:r-s1-ref");
    expect(result.patch.ruleOrder).not.toContain("custom-rule:r-s1-str");
    expect(result.patch.ruleOrder).toContain("custom-rule:r-s2-str");
    expect(result.patch.ruleOrder).toContain("custom-rule:r-keep");
  });

  it("keeps proxyGroupAdvanced and dialerProxyGroups references unchanged when removed group is unused", () => {
    const state = buildState({
      sources: [src({ id: "s1", standaloneGroup: true })],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "   ", emoji: "", groupType: "select" },
      ],
      proxyGroupAdvanced: {
        ai: { includeRegex: "US" },
      },
      dialerProxyGroups: [
        { id: "d1", name: "Relay", type: "select", relayNodes: ["DIRECT"], targetNodes: [] },
      ],
    });

    const result = syncStoreWithSources(state, [src({ id: "s1", standaloneGroup: false })]);

    expect(result.changedGroups).toBe(true);
    expect(result.patch.proxyGroupAdvanced).toBe(state.proxyGroupAdvanced);
    expect(result.patch.dialerProxyGroups).toBe(state.dialerProxyGroups);
  });

  it("cleans orphan sourceIds and sourceOrder when deleting a non-standalone source", () => {
    const state = buildState({
      sources: [src({ id: "s1" }), src({ id: "s2" })],
      proxyGroupAdvanced: {
        select: { sourceIds: ["s1"] },
        auto: { sourceOrder: ["s1"] },
        ai: { sourceIds: ["s1", "s2"], sourceOrder: ["s1", "s2"], includeRegex: "US" },
        youtube: { sourceIds: ["s2"], sourceOrder: ["s2"] },
      },
      customProxyGroups: [
        {
          id: "only-source-ids",
          name: "🧩 仅来源筛选",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceIds: ["s1"] },
        },
        {
          id: "only-source-order",
          name: "🧩 仅来源排序",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceOrder: ["s1"] },
        },
        {
          id: "mixed-source-refs",
          name: "🧩 混合来源配置",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceIds: ["s1", "s2"], sourceOrder: ["s2", "s1"], includeRegex: "HK" },
        },
        {
          id: "unaffected",
          name: "🧩 不受影响",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceIds: ["s2"], sourceOrder: ["s2"] },
        },
      ],
    });

    const nextSources = [src({ id: "s2" })];
    const result = syncStoreWithSources(state, nextSources);

    expect(result.changedGroups).toBe(true);
    expect(result.patch.sources).toBe(nextSources);
    expect(result.patch.proxyGroupAdvanced).toEqual({
      ai: { sourceIds: ["s2"], sourceOrder: ["s2"], includeRegex: "US" },
      youtube: { sourceIds: ["s2"], sourceOrder: ["s2"] },
    });
    expect(result.patch.proxyGroupAdvanced?.youtube).toBe(state.proxyGroupAdvanced.youtube);
    expect(result.patch.customProxyGroups).toEqual([
      {
        id: "only-source-ids",
        name: "🧩 仅来源筛选",
        emoji: "🧩",
        groupType: "select",
      },
      {
        id: "only-source-order",
        name: "🧩 仅来源排序",
        emoji: "🧩",
        groupType: "select",
      },
      {
        id: "mixed-source-refs",
        name: "🧩 混合来源配置",
        emoji: "🧩",
        groupType: "select",
        advanced: { sourceIds: ["s2"], sourceOrder: ["s2"], includeRegex: "HK" },
      },
      {
        id: "unaffected",
        name: "🧩 不受影响",
        emoji: "🧩",
        groupType: "select",
        advanced: { sourceIds: ["s2"], sourceOrder: ["s2"] },
      },
    ]);
    expect(result.patch.customProxyGroups?.[3]).toBe(state.customProxyGroups[3]);
  });

  it("patches only the changed collection or keeps the fast path when deleting an unused non-standalone source", () => {
    const unusedState = buildState({
      sources: [src({ id: "s1" }), src({ id: "s2" })],
      proxyGroupAdvanced: { ai: { sourceIds: ["s2"], sourceOrder: ["s2"] } },
      customProxyGroups: [
        {
          id: "g1",
          name: "🧩 组",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceIds: ["s2"], sourceOrder: ["s2"] },
        },
      ],
    });
    const nextSources = [src({ id: "s2" })];
    expect(syncStoreWithSources(unusedState, nextSources)).toEqual({
      changedGroups: false,
      patch: { sources: nextSources },
    });

    const mapOnlyState = buildState({
      sources: [src({ id: "s1" }), src({ id: "s2" })],
      proxyGroupAdvanced: { ai: { sourceIds: ["s1"] } },
      customProxyGroups: [
        { id: "g1", name: "🧩 组", emoji: "🧩", groupType: "select", advanced: { sourceIds: ["s2"] } },
      ],
    });
    const mapOnlyResult = syncStoreWithSources(mapOnlyState, nextSources);
    expect(mapOnlyResult).toEqual({
      changedGroups: true,
      patch: { sources: nextSources, proxyGroupAdvanced: {} },
    });
    expect("customProxyGroups" in mapOnlyResult.patch).toBe(false);

    const groupOnlyState = buildState({
      sources: [src({ id: "s1" }), src({ id: "s2" })],
      proxyGroupAdvanced: { ai: { sourceIds: ["s2"] } },
      customProxyGroups: [
        { id: "g1", name: "🧩 组", emoji: "🧩", groupType: "select", advanced: { sourceOrder: ["s1"] } },
      ],
    });
    const groupOnlyResult = syncStoreWithSources(groupOnlyState, nextSources);
    expect(groupOnlyResult).toEqual({
      changedGroups: true,
      patch: {
        sources: nextSources,
        customProxyGroups: [{ id: "g1", name: "🧩 组", emoji: "🧩", groupType: "select" }],
      },
    });
    expect("proxyGroupAdvanced" in groupOnlyResult.patch).toBe(false);
  });

  it("cleans sourceIds and sourceOrder when standalone groups also change during deletion", () => {
    const standaloneState = buildState({
      sources: [
        src({ id: "s1", standaloneGroup: true }),
        src({ id: "s2", standaloneGroup: true }),
      ],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 订阅链接 #1", emoji: "📦", groupType: "select" },
        { id: "source-group:s2", sourceId: "s2", name: "📦 订阅链接 #2", emoji: "📦", groupType: "select" },
        {
          id: "g1",
          name: "🧩 组",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceIds: ["s1", "s2"], sourceOrder: ["s1"] },
        },
      ],
      proxyGroupAdvanced: {
        select: { sourceIds: ["s1"], sourceOrder: ["s1"] },
        auto: { sourceOrder: ["s1", "s2"] },
      },
    });

    const standaloneResult = syncStoreWithSources(standaloneState, [
      src({ id: "s2", standaloneGroup: true }),
    ]);
    expect(standaloneResult.changedGroups).toBe(true);
    expect(standaloneResult.patch.proxyGroupAdvanced).toEqual({
      auto: { sourceOrder: ["s2"] },
    });
    expect(standaloneResult.patch.customProxyGroups?.find((g) => g.id === "g1")).toEqual({
      id: "g1",
      name: "🧩 组",
      emoji: "🧩",
      groupType: "select",
      advanced: { sourceIds: ["s2"] },
    });

    const mixedState = buildState({
      sources: [
        src({ id: "s1" }),
        src({ id: "s2", standaloneGroup: true }),
      ],
      proxyGroupAdvanced: {
        ai: { sourceIds: ["s1", "s2"], sourceOrder: ["s1", "s2"] },
      },
      customProxyGroups: [
        {
          id: "g1",
          name: "🧩 组",
          emoji: "🧩",
          groupType: "select",
          advanced: { sourceIds: ["s1"], sourceOrder: ["s1"] },
        },
      ],
    });
    const mixedResult = syncStoreWithSources(mixedState, [
      src({ id: "s2", remark: "新组", standaloneGroup: true }),
    ]);
    expect(mixedResult.changedGroups).toBe(true);
    expect(mixedResult.patch.proxyGroupAdvanced).toEqual({
      ai: { sourceIds: ["s2"], sourceOrder: ["s2"] },
    });
    expect(mixedResult.patch.customProxyGroups?.find((g) => g.id === "g1")).toEqual({
      id: "g1",
      name: "🧩 组",
      emoji: "🧩",
      groupType: "select",
    });
  });

  it("syncs region sub-groups from effectiveNodes and backfills legacy prefix-only region groups", () => {
    const nodes = [
      {
        name: "🇺🇸 US-01",
        _originName: "🇺🇸 US-01",
        _sourceIds: ["s1"],
        type: "ss",
        server: "us.example.com",
        port: 443,
        cipher: "aes-128-gcm",
        password: "p",
      } as any,
      {
        name: "🇯🇵 JP-Filtered",
        _originName: "🇯🇵 JP-Filtered",
        _sourceIds: ["s1"],
        type: "ss",
        server: "jp.example.com",
        port: 443,
        cipher: "aes-128-gcm",
        password: "p",
      } as any,
    ];

    const state = buildState({
      sources: [src({ id: "s1", remark: "赔钱", regionGroups: true })],
      nodes,
      customProxyGroups: [
        {
          id: "source-region-group:s1:us",
          sourceId: "s1",
          name: "🇺🇸 赔钱-美国",
          emoji: "🇺🇸",
          groupType: "url-test",
        },
      ],
    });

    const backfilled = syncStoreWithSources(state, state.sources, {
      nodeNameFilter: { enabled: true, excludeRegexes: ["JP-Filtered"] },
    });
    expect(backfilled.changedGroups).toBe(true);
    expect(backfilled.patch.customProxyGroups).toEqual([
      expect.objectContaining({
        id: "source-region-group:s1:us",
        sourceId: "s1",
        sourceRegion: "us",
        name: "🇺🇸 赔钱-美国",
      }),
    ]);

    const steadyState = buildState({
      ...state,
      nodeNameFilter: { enabled: true, excludeRegexes: ["JP-Filtered"] },
      customProxyGroups: backfilled.patch.customProxyGroups!,
    });
    expect(syncStoreWithSources(steadyState, steadyState.sources)).toEqual({
      changedGroups: false,
      patch: { sources: steadyState.sources },
    });
  });
});

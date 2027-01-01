import { describe, expect, it } from "vitest";
import {
  REGION_PRESETS,
  detectNodeRegions,
  isNodeRegion,
  normalizeProxyGroupAdvancedConfig,
  normalizeProxyGroupMemberRef,
  reorderMemberRefsBySourceOrder,
  resolveProxyGroupMembers,
} from "./proxy-group-advanced";
import { withNodeSourceId } from "./subscription/node-source-state";
import type { ParsedNode } from "@subboost/core/types/node";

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

describe("resolveProxyGroupMembers", () => {
  it("normalizes advanced config and member refs conservatively", () => {
    expect(normalizeProxyGroupMemberRef({ kind: "node", name: " Node A " })).toEqual({ kind: "node", name: "Node A" });
    expect(normalizeProxyGroupMemberRef({ kind: "module", id: " auto " })).toEqual({ kind: "module", id: "auto" });
    expect(normalizeProxyGroupMemberRef({ kind: "custom", id: " media " })).toEqual({ kind: "custom", id: "media" });
    expect(normalizeProxyGroupMemberRef({ kind: "direct" })).toEqual({ kind: "direct" });
    expect(normalizeProxyGroupMemberRef({ kind: "reject" })).toEqual({ kind: "reject" });
    expect(normalizeProxyGroupMemberRef(null)).toBeNull();
    expect(normalizeProxyGroupMemberRef("DIRECT")).toBeNull();
    expect(normalizeProxyGroupMemberRef({ kind: "node", name: "" })).toBeNull();
    expect(normalizeProxyGroupMemberRef({ kind: "module", id: " " })).toBeNull();
    expect(normalizeProxyGroupMemberRef({ kind: "custom", id: " " })).toBeNull();
    expect(normalizeProxyGroupMemberRef([])).toBeNull();

    expect(
      normalizeProxyGroupAdvancedConfig({
        sourceIds: [" source-a ", "source-a", "", 1],
        sourceOrder: [" source-b ", "source-b", "source-a", "", 2],
        regions: ["US", "other", "bad", "us"],
        includeRegex: " IEPL ",
        excludeRegex: " 测试 ",
        groupType: "load-balance",
        strategy: "bad",
        extraMembers: [{ kind: "direct" }, { kind: "direct" }, { kind: "node", name: "Node A" }],
        excludedMembers: [{ kind: "reject" }, { kind: "node", name: "" }],
        memberOrder: [{ kind: "node", name: "Node A" }, { kind: "node", name: "Node A" }],
      }),
    ).toEqual({
      sourceIds: ["source-a"],
      sourceOrder: ["source-b", "source-a"],
      regions: ["us", "other"],
      includeRegex: "IEPL",
      excludeRegex: "测试",
      groupType: "load-balance",
      strategy: "consistent-hashing",
      extraMembers: [{ kind: "direct" }, { kind: "node", name: "Node A" }],
      excludedMembers: [{ kind: "reject" }],
      memberOrder: [{ kind: "node", name: "Node A" }],
    });

    expect(normalizeProxyGroupAdvancedConfig(null)).toEqual({});
    expect(normalizeProxyGroupAdvancedConfig({ groupType: "select", strategy: "round-robin" })).toEqual({
      groupType: "select",
    });
    expect(normalizeProxyGroupAdvancedConfig([])).toEqual({});
    expect(normalizeProxyGroupAdvancedConfig({ groupType: "url-test" })).toEqual({ groupType: "url-test" });
    expect(normalizeProxyGroupAdvancedConfig({ groupType: "fallback" })).toEqual({ groupType: "fallback" });
    expect(normalizeProxyGroupAdvancedConfig({ groupType: "direct-first" })).toEqual({ groupType: "direct-first" });
    expect(normalizeProxyGroupAdvancedConfig({ groupType: "reject-first" })).toEqual({ groupType: "reject-first" });
    expect(normalizeProxyGroupAdvancedConfig({ groupType: "unknown" })).toEqual({});
    expect(
      normalizeProxyGroupAdvancedConfig({
        sourceIds: "source-a",
        sourceOrder: [" ", 1],
        regions: "us",
        includeRegex: 1,
        excludeRegex: 2,
        groupType: "load-balance",
        strategy: "round-robin",
        extraMembers: "bad",
        excludedMembers: "bad",
        memberOrder: "bad",
      }),
    ).toEqual({
      groupType: "load-balance",
      strategy: "round-robin",
    });
  });

  it("filters self custom references without dropping a node with the same name", () => {
    const result = resolveProxyGroupMembers({
      defaultProxyNames: ["Self Group", "Other Node"],
      availableProxyNames: ["Self Group", "Other Node", "Peer Group"],
      nodes: [node("Self Group"), node("Other Node")],
      customProxyGroups: [
        { id: "self", name: "Self Group", emoji: "", groupType: "select" },
        { id: "peer", name: "Peer Group", emoji: "", groupType: "select" },
      ],
      advanced: {
        extraMembers: [
          { kind: "custom", id: "self" },
          { kind: "custom", id: "peer" },
        ],
        memberOrder: [
          { kind: "node", name: "Self Group" },
          { kind: "custom", id: "self" },
          { kind: "custom", id: "peer" },
        ],
      },
      self: { kind: "custom", id: "self", name: "Self Group" },
    });

    expect(result.included.map((member) => member.key)).toEqual([
      "node:Self Group",
      "custom:peer",
      "node:Other Node",
    ]);
    expect(result.proxyNames).toEqual(["Self Group", "Peer Group", "Other Node"]);
    expect(result.included.map((member) => member.key)).not.toContain("custom:self");
  });

  it("applies source, region, regex, exclusion, and extra-member filters together", () => {
    const result = resolveProxyGroupMembers({
      defaultProxyNames: [
        "US Source",
        "US Other",
        "Japan Source",
        "Mars Source",
        "DIRECT",
        "REJECT",
      ],
      nodes: [
        withNodeSourceId(node("US Source"), "source-a"),
        withNodeSourceId(node("US Other"), "source-b"),
        withNodeSourceId(node("Japan Source"), "source-a"),
        withNodeSourceId(node("Mars Source"), "source-a"),
      ],
      advanced: {
        sourceIds: ["source-a"],
        regions: ["us", "other"],
        includeRegex: "Source|DIRECT",
        excludeRegex: "Mars",
        extraMembers: [{ kind: "direct" }],
        excludedMembers: [{ kind: "reject" }],
      },
    });

    expect(result.included.map((member) => member.key)).toEqual([
      "node:US Source",
      "direct:DIRECT",
    ]);
    expect(result.excluded.map((member) => member.key)).toEqual([
      "node:US Other",
      "node:Japan Source",
      "node:Mars Source",
      "reject:REJECT",
    ]);

    const invalidRegexResult = resolveProxyGroupMembers({
      defaultProxyNames: ["US Source"],
      nodes: [withNodeSourceId(node("US Source"), "source-a")],
      advanced: {
        sourceIds: ["source-a"],
        includeRegex: "[",
        excludeRegex: "[",
      },
    });

    expect(invalidRegexResult.proxyNames).toEqual(["US Source"]);
  });

  it("resolves module/custom members, unavailable refs, and explicit ordering", () => {
    const result = resolveProxyGroupMembers({
      defaultProxyNames: ["Auto", "Custom", "Unknown", "DIRECT"],
      availableProxyNames: ["Auto", "Custom", "Other Node", "REJECT"],
      nodes: [node("Other Node")],
      moduleNames: { auto: "Auto" },
      customProxyGroups: [
        { id: "custom", name: "Custom", emoji: "", groupType: "select" },
        { id: "disabled", name: "Disabled", emoji: "", groupType: "select", enabled: false },
      ],
      advanced: {
        extraMembers: [
          { kind: "node", name: "Other Node" },
          { kind: "custom", id: "missing" },
          { kind: "custom", id: "disabled" },
          { kind: "reject" },
        ],
        memberOrder: [
          { kind: "reject" },
          { kind: "node", name: "Other Node" },
          { kind: "module", id: "auto" },
        ],
      },
      self: { kind: "module", id: "self", name: "Self" },
    });

    expect(result.included.map((member) => member.key)).toEqual([
      "reject:REJECT",
      "node:Other Node",
      "module:auto",
      "custom:custom",
      "direct:DIRECT",
    ]);
    expect(result.excluded.map((member) => member.key)).toEqual([]);
  });

  it("covers fallback members, unmatched regions, and unavailable candidate handling", () => {
    const unmatchedRegion = resolveProxyGroupMembers({
      defaultProxyNames: ["France Node"],
      nodes: [node("France Node")],
      advanced: { regions: ["jp"] },
    });
    const otherRegion = resolveProxyGroupMembers({
      defaultProxyNames: ["US Relay", "Relay X"],
      nodes: [node("US Relay"), node("Relay X")],
      advanced: { regions: ["other"] },
    });
    const extraOnly = resolveProxyGroupMembers({
      defaultProxyNames: [],
      nodes: [node("Extra Node")],
      moduleNames: { auto: "Auto" },
      customProxyGroups: [
        { id: "custom", name: "Custom", emoji: "", groupType: "select" },
        { id: "empty-name", name: " ", emoji: "", groupType: "select" },
        { id: "disabled", name: "Disabled", emoji: "", groupType: "select", enabled: false },
      ],
      advanced: {
        extraMembers: [
          { kind: "direct" },
          { kind: "reject" },
          { kind: "node", name: "Extra Node" },
          { kind: "node", name: "Missing Node" },
          { kind: "module", id: "auto" },
          { kind: "module", id: "missing" },
          { kind: "custom", id: "custom" },
          { kind: "custom", id: "empty-name" },
          { kind: "custom", id: "disabled" },
        ],
        excludedMembers: [{ kind: "reject" }],
        memberOrder: [
          { kind: "custom", id: "custom" },
          { kind: "custom", id: "custom" },
          { kind: "module", id: "missing" },
          { kind: "direct" },
        ],
      },
    });

    expect(unmatchedRegion.included).toEqual([]);
    expect(unmatchedRegion.excluded.map((member) => member.key)).toEqual(["node:France Node"]);
    expect(otherRegion.included.map((member) => member.key)).toEqual(["node:Relay X"]);
    expect(otherRegion.excluded.map((member) => member.key)).toEqual(["node:US Relay"]);
    expect(extraOnly.included.map((member) => member.key)).toEqual([
      "custom:custom",
      "direct:DIRECT",
      "node:Extra Node",
      "module:auto",
    ]);
    expect(extraOnly.excluded.map((member) => member.key)).toEqual(["reject:REJECT"]);
  });

  it("handles malformed names, missing refs, and self guards while resolving extras", () => {
    const result = resolveProxyGroupMembers({
      defaultProxyNames: ["", "Auto", "Self Module", "Disabled", "Nameless", "Node A", "Node A", "Ghost"],
      nodes: [node("Node A"), node("Allowed")],
      moduleNames: {
        "": "Bad Module",
        auto: "Auto",
        blank: " ",
        self: "Self Module",
      },
      customProxyGroups: [
        { id: "disabled", name: "Disabled", emoji: "", groupType: "select", enabled: false },
        { id: "", name: "No Id", emoji: "", groupType: "select" },
        { id: "nameless", name: " ", emoji: "", groupType: "select" },
        { id: "custom", name: "Custom", emoji: "", groupType: "select" },
      ],
      advanced: {
        extraMembers: [
          { kind: "module", id: "auto" },
          { kind: "module", id: "blank" },
          { kind: "module", id: "missing" },
          { kind: "custom", id: "custom" },
          { kind: "custom", id: "nameless" },
          { kind: "node", name: "Allowed" },
          { kind: "node", name: "Missing Node" },
          { kind: "direct" },
        ],
        excludedMembers: [{ kind: "module", id: "auto" }],
        memberOrder: [
          { kind: "node", name: "Missing Node" },
          { kind: "custom", id: "custom" },
          { kind: "direct" },
        ],
      },
      self: { kind: "module", id: "self", name: "Self Module" },
    });

    expect(result.included.map((member) => member.key)).toEqual([
      "custom:custom",
      "direct:DIRECT",
      "node:Node A",
      "node:Allowed",
    ]);
    expect(result.excluded.map((member) => member.key)).toEqual(["module:auto"]);
  });

  it("keeps fallback resolution stable for sparse options and filter misses", () => {
    expect(
      normalizeProxyGroupAdvancedConfig({
        regions: [1, "DE"],
        groupType: "load-balance",
        strategy: "sticky-sessions",
      }),
    ).toEqual({
      regions: ["de"],
      groupType: "load-balance",
      strategy: "sticky-sessions",
    });

    const noAvailableNames = resolveProxyGroupMembers({
      defaultProxyNames: ["REJECT", "Missing Node", "German Node", "Hidden Node", 1] as unknown as string[],
      nodes: [withNodeSourceId(node("German Node"), "source-a"), node("Hidden Node")],
      advanced: {
        sourceIds: ["source-b"],
        includeRegex: "Visible",
      },
    });
    const noAdvanced = resolveProxyGroupMembers({
      defaultProxyNames: ["German Node"],
      nodes: [node("German Node")],
    });
    const emptyNames = resolveProxyGroupMembers({
      defaultProxyNames: undefined as unknown as string[],
      availableProxyNames: undefined,
      nodes: [node("German Node")],
      advanced: {},
    });

    expect(noAvailableNames.included.map((member) => member.key)).toEqual(["reject:REJECT"]);
    expect(noAvailableNames.excluded.map((member) => member.key)).toEqual(["node:German Node", "node:Hidden Node"]);
    expect(noAdvanced.proxyNames).toEqual(["German Node"]);
    expect(emptyNames.included).toEqual([]);
    expect(emptyNames.excluded).toEqual([]);
  });

  it("normalizes sparse advanced values and resolves members from fallback references", () => {
    expect(
      normalizeProxyGroupAdvancedConfig({
        sourceIds: ["", " source-a ", "source-b"],
        regions: ["bad", "KR", "kr"],
        includeRegex: " ",
        excludeRegex: "",
        groupType: "load-balance",
        strategy: "sticky-sessions",
        extraMembers: [
          null,
          { kind: "node", name: " Node B " },
          { kind: "node", name: "Node B" },
          { kind: "module", id: " auto " },
          { kind: "custom", id: "custom" },
        ],
        excludedMembers: [
          { kind: "direct" },
          { kind: "direct" },
          { kind: "custom", id: "disabled" },
        ],
        memberOrder: [
          { kind: "custom", id: "custom" },
          { kind: "module", id: "auto" },
          { kind: "direct" },
        ],
      }),
    ).toEqual({
      sourceIds: ["source-a", "source-b"],
      regions: ["kr"],
      groupType: "load-balance",
      strategy: "sticky-sessions",
      extraMembers: [
        { kind: "node", name: "Node B" },
        { kind: "module", id: "auto" },
        { kind: "custom", id: "custom" },
      ],
      excludedMembers: [{ kind: "direct" }, { kind: "custom", id: "disabled" }],
      memberOrder: [
        { kind: "custom", id: "custom" },
        { kind: "module", id: "auto" },
        { kind: "direct" },
      ],
    });

    const result = resolveProxyGroupMembers({
      defaultProxyNames: ["Auto", "Custom", "DIRECT", "REJECT", "Korea Node", "Unknown"],
      availableProxyNames: ["Auto", "Custom", "DIRECT", "REJECT", "Korea Node", "Other Node"],
      nodes: [withNodeSourceId(node("Korea Node"), "source-a"), withNodeSourceId(node("Other Node"), "source-b")],
      moduleNames: { auto: "Auto", blank: " " },
      customProxyGroups: [
        { id: "custom", name: "Custom", emoji: "", groupType: "select" },
        { id: "disabled", name: "Disabled", emoji: "", groupType: "select", enabled: false },
      ],
      advanced: {
        sourceIds: ["source-a"],
        regions: ["kr"],
        extraMembers: [
          { kind: "node", name: "Other Node" },
          { kind: "module", id: "auto" },
          { kind: "custom", id: "custom" },
          { kind: "direct" },
          { kind: "custom", id: "disabled" },
        ],
        excludedMembers: [{ kind: "direct" }],
        memberOrder: [
          { kind: "custom", id: "custom" },
          { kind: "module", id: "auto" },
          { kind: "node", name: "Korea Node" },
          { kind: "node", name: "Other Node" },
        ],
      },
    });

    expect(result.included.map((member) => member.key)).toEqual([
      "custom:custom",
      "module:auto",
      "node:Korea Node",
      "node:Other Node",
      "reject:REJECT",
    ]);
    expect(result.excluded.map((member) => member.key)).toEqual(["direct:DIRECT"]);
  });

  it("sorts source-bound groups and nodes in separate slot buckets while preserving fixed slots and within-source order", () => {
    const result = resolveProxyGroupMembers({
      defaultProxyNames: [
        "Auto",
        "Group A",
        "Group C",
        "Group B",
        "Plain Custom",
        "DIRECT",
        "REJECT",
        "A-1",
        "D-1",
        "No Source",
        "B-1",
        "A-2",
        "B-2",
        "C-1",
      ],
      nodes: [
        withNodeSourceId(node("A-1"), "src-a"),
        withNodeSourceId(node("D-1"), "src-d"),
        node("No Source"),
        withNodeSourceId(node("B-1"), "src-b"),
        withNodeSourceId(node("A-2"), "src-a"),
        withNodeSourceId(node("B-2"), "src-b"),
        withNodeSourceId(node("C-1"), "src-c"),
      ],
      moduleNames: { auto: "Auto" },
      customProxyGroups: [
        { id: "source-group:src-a", sourceId: "src-a", name: "Group A", emoji: "", groupType: "select" },
        { id: "source-group:src-c", name: "Group C", emoji: "", groupType: "select" },
        { id: "source-group:src-b", sourceId: "src-b", name: "Group B", emoji: "", groupType: "select" },
        { id: "plain", name: "Plain Custom", emoji: "", groupType: "select" },
        { id: "source-group:src-c-dup", sourceId: "src-c", name: "Group C Dup", emoji: "", groupType: "select" },
      ],
      advanced: {
        sourceOrder: [" src-b ", "src-a", "src-b"],
      },
    });

    expect(result.proxyNames).toEqual([
      "Auto",
      "Group B",
      "Group A",
      "Group C",
      "Plain Custom",
      "DIRECT",
      "REJECT",
      "B-1",
      "B-2",
      "A-1",
      "A-2",
      "C-1",
      "D-1",
      "No Source",
    ]);
  });

  it("ranks multi-source deduplicated nodes by earliest matched source and applies memberOrder on top", () => {
    const multiAB = withNodeSourceId(withNodeSourceId(node("Multi AB"), "src-a"), "src-b");
    const multiBC = withNodeSourceId(withNodeSourceId(node("Multi BC"), "src-b"), "src-c");
    const nodeA = withNodeSourceId(node("Node A"), "src-a");
    const nodeBOnly = withNodeSourceId(node("Node B Only"), "src-b");

    const unfiltered = resolveProxyGroupMembers({
      defaultProxyNames: ["Node A", "Multi AB", "Multi BC"],
      nodes: [nodeA, multiAB, multiBC],
      advanced: {
        sourceOrder: ["src-b", "src-a", "src-c"],
      },
    });
    expect(unfiltered.proxyNames).toEqual(["Multi AB", "Multi BC", "Node A"]);

    const filtered = resolveProxyGroupMembers({
      defaultProxyNames: ["Node A", "Multi BC", "Node B Only"],
      nodes: [nodeA, multiBC, nodeBOnly],
      advanced: {
        sourceIds: ["src-a", "src-c"],
        sourceOrder: ["src-b", "src-a", "src-c"],
        extraMembers: [{ kind: "node", name: "Node B Only" }],
      },
    });
    expect(filtered.proxyNames).toEqual(["Node B Only", "Node A", "Multi BC"]);

    const withMemberOrder = resolveProxyGroupMembers({
      defaultProxyNames: ["DIRECT", "A-1", "B-1", "A-2"],
      nodes: [
        withNodeSourceId(node("A-1"), "src-a"),
        withNodeSourceId(node("B-1"), "src-b"),
        withNodeSourceId(node("A-2"), "src-a"),
      ],
      advanced: {
        sourceOrder: ["src-b", "src-a"],
        memberOrder: [{ kind: "node", name: "A-2" }],
      },
    });
    expect(withMemberOrder.proxyNames).toEqual(["A-2", "DIRECT", "B-1", "A-1"]);
  });

  it("reorders existing member refs by sourceOrder without losing within-source tuning or disabled source groups", () => {
    const nodes = [
      withNodeSourceId(node("A-2"), "src-a"),
      withNodeSourceId(node("B-2"), "src-b"),
      withNodeSourceId(node("A-1"), "src-a"),
      withNodeSourceId(node("B-1"), "src-b"),
      withNodeSourceId(withNodeSourceId(node("Multi BC"), "src-b"), "src-c"),
      withNodeSourceId(node("C-1"), "src-c"),
      node("Plain"),
    ];
    const members = [
      { kind: "module" as const, id: "auto" },
      { kind: "custom" as const, id: "source-group:src-a" },
      { kind: "custom" as const, id: "source-group:src-b" },
      { kind: "custom" as const, id: "plain" },
      { kind: "direct" as const },
      { kind: "reject" as const },
      { kind: "node" as const, name: "Plain" },
      { kind: "node" as const, name: "A-2" },
      { kind: "node" as const, name: "Missing" },
      { kind: "node" as const, name: "B-2" },
      { kind: "node" as const, name: "A-1" },
      { kind: "node" as const, name: "B-1" },
    ];
    const customProxyGroups = [
      { id: "", name: "Ignored", emoji: "", groupType: "select" as const },
      { id: "source-group:src-a", name: "Group A", emoji: "", groupType: "select" as const, enabled: false },
      { id: "source-group:src-b", sourceId: "src-b", name: "Group B", emoji: "", groupType: "select" as const },
      { id: "plain", name: "Plain", emoji: "", groupType: "select" as const },
    ];

    expect(
      reorderMemberRefsBySourceOrder({
        members: [
          { kind: "node", name: " A-2 " },
          { kind: "node", name: "A-2" },
          { kind: "node", name: "B-2" },
        ],
        sourceOrder: ["", " "],
        nodes,
      }),
    ).toEqual([
      { kind: "node", name: "A-2" },
      { kind: "node", name: "B-2" },
    ]);

    expect(
      reorderMemberRefsBySourceOrder({
        members,
        sourceOrder: ["src-b", "src-a"],
        nodes,
        customProxyGroups,
      }),
    ).toEqual([
      { kind: "module", id: "auto" },
      { kind: "custom", id: "source-group:src-b" },
      { kind: "custom", id: "source-group:src-a" },
      { kind: "custom", id: "plain" },
      { kind: "direct" },
      { kind: "reject" },
      { kind: "node", name: "B-2" },
      { kind: "node", name: "B-1" },
      { kind: "node", name: "A-2" },
      { kind: "node", name: "A-1" },
      { kind: "node", name: "Plain" },
      { kind: "node", name: "Missing" },
    ]);

    expect(
      reorderMemberRefsBySourceOrder({
        members: [
          { kind: "custom", id: "source-group:src-a" },
          { kind: "custom", id: "source-region-group:src-b:us" },
          { kind: "node", name: "Multi BC" },
          { kind: "node", name: "A-1" },
          { kind: "node", name: "C-1" },
        ],
        sourceOrder: ["src-b", "src-a", "src-c"],
        sourceIds: ["src-a", "src-c"],
        nodes,
        customProxyGroups: [
          { id: "source-group:src-a", name: "Group A", emoji: "", groupType: "select" },
          { id: "source-region-group:src-b:us", name: "Group B US", emoji: "🇺🇸", groupType: "url-test" },
        ],
      }),
    ).toEqual([
      { kind: "custom", id: "source-region-group:src-b:us" },
      { kind: "custom", id: "source-group:src-a" },
      { kind: "node", name: "A-1" },
      { kind: "node", name: "Multi BC" },
      { kind: "node", name: "C-1" },
    ]);
  });

  it("validates all 20 region presets and boundary-accurate region detection", () => {
    expect(REGION_PRESETS.map((preset) => preset.id)).toEqual([
      "us",
      "hk",
      "jp",
      "sg",
      "tw",
      "kr",
      "uk",
      "de",
      "fr",
      "ca",
      "au",
      "ru",
      "tr",
      "nl",
      "in",
      "my",
      "th",
      "ar",
      "br",
      "other",
    ]);
    expect(REGION_PRESETS.at(-1)).toEqual({
      id: "other",
      label: "其他",
      emoji: "🌐",
      keywords: [],
    });

    for (const preset of REGION_PRESETS) {
      expect(isNodeRegion(preset.id)).toBe(true);
    }
    expect(isNodeRegion("US")).toBe(false);
    expect(isNodeRegion("bad")).toBe(false);
    expect(isNodeRegion("")).toBe(false);
    expect(isNodeRegion(null)).toBe(false);
    expect(isNodeRegion(undefined)).toBe(false);
    expect(isNodeRegion(42)).toBe(false);

    expect(detectNodeRegions("US01")).toEqual(["us"]);
    expect(detectNodeRegions("US-01")).toEqual(["us"]);
    expect(detectNodeRegions("[US] Node")).toEqual(["us"]);
    expect(detectNodeRegions("美国US")).toEqual(["us"]);
    expect(detectNodeRegions("专线US")).toEqual(["us"]);
    expect(detectNodeRegions("🇺🇸 硅谷 01")).toEqual(["us"]);
    expect(detectNodeRegions("HK01")).toEqual(["hk"]);
    expect(detectNodeRegions("HKG-02")).toEqual(["hk"]);
    expect(detectNodeRegions("JPN-Tokyo")).toEqual(["jp"]);
    expect(detectNodeRegions("SGP-01")).toEqual(["sg"]);
    expect(detectNodeRegions("TWN-彰化")).toEqual(["tw"]);
    expect(detectNodeRegions("KOR-春川")).toEqual(["kr"]);
    expect(detectNodeRegions("GBR-英國")).toEqual(["uk"]);
    expect(detectNodeRegions("DEU-德國")).toEqual(["de"]);
    expect(detectNodeRegions("FRA-法國")).toEqual(["fr"]);
    expect(detectNodeRegions("CAN-温哥华")).toEqual(["ca"]);
    expect(detectNodeRegions("AUS-澳洲")).toEqual(["au"]);
    expect(detectNodeRegions("🇷🇺 莫斯科 RU01")).toEqual(["ru"]);
    expect(detectNodeRegions("Russia-01")).toEqual(["ru"]);
    expect(detectNodeRegions("Australia-01")).toEqual(["au"]);
    expect(detectNodeRegions("🇹🇷 Türkiye-01")).toEqual(["tr"]);
    expect(detectNodeRegions("TR-伊斯坦布尔")).toEqual(["tr"]);
    expect(detectNodeRegions("🇳🇱 NLD-阿姆斯特丹")).toEqual(["nl"]);
    expect(detectNodeRegions("🇮🇳 IND-孟买")).toEqual(["in"]);
    expect(detectNodeRegions("🇲🇾 大马-吉隆坡")).toEqual(["my"]);
    expect(detectNodeRegions("🇹🇭 THA-曼谷")).toEqual(["th"]);
    expect(detectNodeRegions("🇦🇷 ARG-布宜诺斯艾利斯")).toEqual(["ar"]);
    expect(detectNodeRegions("🇧🇷 BRA-圣保罗")).toEqual(["br"]);
    expect(detectNodeRegions("🇧🇷➡️🇺🇸 巴美专线")).toEqual(["us", "br"]);

    expect(detectNodeRegions("Node-01")).toEqual(["other"]);
    expect(detectNodeRegions("Cloudflare")).toEqual(["other"]);
    expect(detectNodeRegions("America")).toEqual(["other"]);
    expect(detectNodeRegions("Auto")).toEqual(["other"]);
    expect(detectNodeRegions("Plus")).toEqual(["other"]);
    expect(detectNodeRegions("Online")).toEqual(["other"]);
    expect(detectNodeRegions("Free-Node")).toEqual(["other"]);
    expect(detectNodeRegions("MySQL-Relay")).toEqual(["other"]);
    expect(detectNodeRegions("Train-Breathe")).toEqual(["other"]);

    const precisionFiltered = resolveProxyGroupMembers({
      defaultProxyNames: [
        "US01",
        "Russia-01",
        "Australia-01",
        "Plus",
        "Node-01",
        "Cloudflare",
        "America",
        "Auto",
        "Online",
      ],
      nodes: [
        node("US01"),
        node("Russia-01"),
        node("Australia-01"),
        node("Plus"),
        node("Node-01"),
        node("Cloudflare"),
        node("America"),
        node("Auto"),
        node("Online"),
      ],
      advanced: {
        regions: ["us", "de", "fr", "ca", "in", "nl", "ar"],
      },
    });
    expect(precisionFiltered.proxyNames).toEqual(["US01"]);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomRule } from "@subboost/core/types/config";
import { initialState } from "../definitions";
import { createCustomActions } from "./custom-actions";

function createHarness(overrides: Record<string, unknown> = {}) {
  let state = {
    ...structuredClone(initialState),
    ...overrides,
  } as any;

  const applyPatch = (patch: any) => {
    if (!patch || patch === state) return;
    state = { ...state, ...patch };
  };

  const setAndGenerateConfig = (updater: any) => {
    applyPatch(updater(state));
  };

  const actions = createCustomActions(vi.fn(), () => state, setAndGenerateConfig);
  return { actions, getState: () => state };
}

function rule(overrides: Partial<CustomRule> = {}): CustomRule {
  return {
    id: "",
    type: "DOMAIN-SUFFIX",
    value: "example.com",
    target: "DIRECT",
    ...overrides,
  } as CustomRule;
}

describe("custom config-store actions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  it("adds, updates, removes, and orders custom rules", () => {
    const { actions, getState } = createHarness();

    actions.addCustomRule(rule({ value: "one.example" }));
    expect(getState().customRules).toHaveLength(1);
    expect(getState().customRules[0]).toEqual(expect.objectContaining({ value: "one.example", target: "DIRECT" }));
    expect(getState().customRules[0].id).toBeTruthy();

    const firstId = getState().customRules[0].id;
    actions.addCustomRules([rule({ id: "provided", value: "two.example" }), rule({ value: "three.example" })]);
    expect(getState().customRules.map((item: CustomRule) => item.value)).toEqual([
      "one.example",
      "two.example",
      "three.example",
    ]);
    expect(getState().customRules[1].id).toBe("provided");

    actions.updateCustomRule(firstId, { target: "Proxy" });
    expect(getState().customRules[0].target).toBe("Proxy");

    actions.setRuleOrder(["custom-rule:provided"]);
    expect(getState().ruleOrder).toContain("custom-rule:provided");

    actions.removeCustomRule(1);
    expect(getState().customRules.map((item: CustomRule) => item.value)).toEqual(["one.example", "three.example"]);
  });

  it("ignores empty bulk rule additions", () => {
    const { actions, getState } = createHarness({ customRules: [rule({ id: "existing" })] });
    const before = getState();

    actions.addCustomRules([]);

    expect(getState()).toBe(before);
  });

  it("adds, removes, and renames custom proxy groups while updating matching rules", () => {
    const { actions, getState } = createHarness({
      customRules: [
        rule({ id: "r1", target: "Old Group" }),
        rule({ id: "r2", target: "DIRECT" }),
        rule({ id: "r3", target: { kind: "custom", id: "custom-group-1767225600000" } }),
      ],
      customRuleSets: [
        { id: "cg-rule-1", name: "CG Rule", behavior: "domain", path: "geosite/example.mrs", target: "Old Group" },
        { id: "cg-rule-2", name: "CG Rule 2", behavior: "domain", path: "geosite/example-2.mrs", target: { kind: "custom", id: "custom-group-1767225600000" } },
      ],
      builtinRuleEdits: {
        "module:ai:openai": { target: "Old Group" },
        "module:ai:anthropic": { target: { kind: "custom", id: "custom-group-1767225600000" }, enabled: false },
        "module:google:google": { enabled: false },
      },
    });

    actions.addCustomProxyGroup({ name: "Old Group", emoji: "🧩", groupType: "select" });
    const groupId = getState().customProxyGroups[0].id;
    expect(groupId).toBe("custom-group-1767225600000");
    expect(getState().customProxyGroups[0]).toEqual(
      expect.objectContaining({ includeInGroupMembers: false })
    );

    actions.updateCustomProxyGroup(groupId, {
      name: "New Group",
    });
    expect(getState().customProxyGroups[0]).toEqual(
      expect.objectContaining({
        name: "New Group",
      })
    );
    expect(getState().customRules[0].target).toBe("New Group");
    expect(getState().customRules[1].target).toBe("DIRECT");
    expect(getState().customRuleSets[0].target).toBe("New Group");
    expect(getState().builtinRuleEdits["module:ai:openai"].target).toBe("New Group");
    expect(getState().customRules[2].target).toEqual({ kind: "custom", id: groupId });

    actions.removeCustomProxyGroup(groupId);
    expect(getState().customProxyGroups).toEqual([]);
    expect(getState().customRuleSets).toEqual([]);
    expect(getState().customRules).toEqual([expect.objectContaining({ id: "r2", target: "DIRECT" })]);
    expect(getState().builtinRuleEdits["module:ai:openai"]).toBeUndefined();
    expect(getState().builtinRuleEdits["module:ai:anthropic"]).toEqual({ enabled: false });
    expect(getState().builtinRuleEdits["module:google:google"]).toEqual({ enabled: false });
  });

  it("removes the group listener binding when deleting a custom proxy group", () => {
    const { actions, getState } = createHarness({
      customProxyGroups: [
        { id: "custom-1", name: "Streaming", emoji: "🧩", groupType: "select" },
      ],
      groupListeners: [
        { id: "gl-1", target: { kind: "custom", id: "custom-1" }, port: 7891 },
        { id: "gl-2", target: { kind: "module", id: "auto" }, port: 7892 },
      ],
    });

    actions.removeCustomProxyGroup("custom-1");

    expect(getState().customProxyGroups).toEqual([]);
    expect(getState().groupListeners).toEqual([
      { id: "gl-2", target: { kind: "module", id: "auto" }, port: 7892 },
    ]);
  });

  it("normalizes advanced custom proxy group fields and keeps blank-name removals narrow", () => {
    const { actions, getState } = createHarness({
      customProxyGroups: [
        { id: "blank", name: " ", emoji: "", groupType: "select" },
      ],
      customRuleSets: [
        { id: "keep", name: "Keep", behavior: "domain", path: "geosite/keep.mrs", target: "Keep" },
      ],
    });

    actions.addCustomProxyGroup({
      name: "Load Balance",
      emoji: "LB",
      enabled: false,
      description: "  Fast nodes  ",
      memberSource: "filtered-nodes",
      includeInGroupMembers: false,
      groupType: "load-balance",
      strategy: "round-robin",
      advanced: {
        includeRegex: "HK",
        sourceIds: ["s1", "s1", ""],
      },
    });

    const groupId = getState().customProxyGroups[1].id;
    expect(getState().customProxyGroups[1]).toEqual(
      expect.objectContaining({
        advanced: expect.objectContaining({ includeRegex: "HK", sourceIds: ["s1"] }),
        description: "Fast nodes",
        enabled: false,
        includeInGroupMembers: false,
        memberSource: "filtered-nodes",
        strategy: "round-robin",
      })
    );

    actions.updateCustomProxyGroup(groupId, {
      enabled: true,
      description: "  Updated  ",
      advanced: { excludeRegex: "US" },
    });
    expect(getState().customProxyGroups[1]).toEqual(
      expect.objectContaining({
        advanced: expect.objectContaining({ excludeRegex: "US" }),
        description: "Updated",
        enabled: true,
      })
    );

    actions.removeCustomProxyGroup("blank");
    expect(getState().customProxyGroups.map((group: { id: string }) => group.id)).toEqual([groupId]);
    expect(getState().customRuleSets).toEqual([
      { id: "keep", name: "Keep", behavior: "domain", path: "geosite/keep.mrs", target: "Keep" },
    ]);
  });

  it("keeps custom rule targets unchanged when group updates do not rename a group", () => {
    const { actions, getState } = createHarness({
      customRules: [rule({ id: "r1", target: "Stable Group" })],
      customProxyGroups: [
        { id: "group-1", name: "Stable Group", emoji: "", groupType: "select" },
      ],
    });

    actions.updateCustomProxyGroup("missing", { name: "Ghost Group" });
    expect(getState().customProxyGroups).toEqual([
      { id: "group-1", name: "Stable Group", emoji: "", groupType: "select" },
    ]);
    expect(getState().customRules[0].target).toBe("Stable Group");

    actions.updateCustomProxyGroup("group-1", { emoji: "S" });
    expect(getState().customProxyGroups[0]).toEqual(
      expect.objectContaining({ name: "Stable Group", emoji: "S" })
    );
    expect(getState().customRules[0].target).toBe("Stable Group");
  });

  it("preserves rule order when a custom proxy group is disabled and re-enabled", () => {
    const { actions, getState } = createHarness({
      customProxyGroups: [
        { id: "custom-1", name: "Custom", emoji: "", groupType: "select" },
      ],
      customRules: [
        rule({
          id: "disabled-target",
          value: "disabled.example.com",
          target: { kind: "custom", id: "custom-1" },
        }),
        rule({ id: "active-target", value: "active.example.com", target: "DIRECT" }),
      ],
      ruleOrder: ["custom-rule:disabled-target", "custom-rule:active-target"],
    });

    actions.updateCustomProxyGroup("custom-1", { enabled: false });

    expect(getState().ruleOrder).toEqual(["custom-rule:disabled-target", "custom-rule:active-target"]);
    actions.updateCustomProxyGroup("custom-1", { enabled: true });
    expect(getState().ruleOrder).toEqual(["custom-rule:disabled-target", "custom-rule:active-target"]);
  });

  it("unchecks standaloneGroup on the bound source when removing a source-bound proxy group", () => {
    const { actions, getState } = createHarness({
      sources: [
        { id: "s1", type: "url", content: "https://one.example/sub", remark: "主力", standaloneGroup: true },
        { id: "s2", type: "yaml", content: "proxies: []", standaloneGroup: false },
        { id: "s3", type: "nodes", content: "", standaloneGroup: true },
      ],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 主力", emoji: "📦", groupType: "select" },
      ],
    });

    actions.removeCustomProxyGroup("source-group:s1");

    expect(getState().customProxyGroups).toEqual([]);
    expect(getState().sources).toEqual([
      expect.objectContaining({ id: "s1", remark: "主力", standaloneGroup: false }),
      expect.objectContaining({ id: "s2", standaloneGroup: false }),
      expect.objectContaining({ id: "s3", standaloneGroup: true }),
    ]);
  });

  it("syncs source remark when renaming a source-bound proxy group and strips leading emoji", () => {
    const { actions, getState } = createHarness({
      sources: [
        { id: "s1", type: "url", content: "https://one.example/sub", remark: "旧名", standaloneGroup: true },
        { id: "s2", type: "yaml", content: "proxies: []", remark: "保持不变", standaloneGroup: true },
      ],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 旧名", emoji: "📦", groupType: "select" },
        { id: "source-group:s2", name: "📦 保持不变", emoji: "📦", groupType: "select" },
      ],
    });

    actions.updateCustomProxyGroup("source-group:s1", { name: "📦 新机场" });
    expect(getState().sources[0].remark).toBe("新机场");
    expect(getState().sources[1].remark).toBe("保持不变");

    actions.updateCustomProxyGroup("source-group:s1", { emoji: "🚀", name: "🚀 高速专线" });
    expect(getState().sources[0].remark).toBe("高速专线");

    actions.updateCustomProxyGroup("source-group:s1", { name: "无图标备注" });
    expect(getState().sources[0].remark).toBe("无图标备注");

    actions.updateCustomProxyGroup("source-group:s1", { name: "🚀   " });
    expect(getState().sources[0].remark).toBeUndefined();
  });

  it("handles rule-order resets, preserved inactive group rules, missing group removals, and untouched builtin edits", () => {
    const { actions, getState } = createHarness({
      customProxyGroups: [
        { id: "g-disabled", name: "Disabled", emoji: "", enabled: false, groupType: "select" },
        { id: "g-active", name: "Active", emoji: "", groupType: "select" },
      ],
      customRules: [
        rule({ id: "r-disabled", value: "off.example", target: { kind: "custom", id: "g-disabled" } }),
        rule({ id: "r-one", value: "one.example", target: "DIRECT" }),
        rule({ id: "r-two", value: "two.example", target: "DIRECT" }),
      ],
      builtinRuleEdits: {
        "module:ai:openai": { enabled: false },
      },
      ruleOrder: [
        "custom-rule:r-disabled",
        "custom-rule:r-one",
        "custom-rule:r-two",
        "module:ai:openai",
      ],
    });

    actions.updateCustomRule("r-two", { value: "two-updated.example" });
    expect(getState().customRules[1].value).toBe("one.example");
    expect(getState().customRules[2].value).toBe("two-updated.example");

    actions.setRuleOrder(["custom-rule:r-two", "custom-rule:r-one"], false);
    expect(getState().ruleOrder.slice(0, 3)).toEqual([
      "custom-rule:r-disabled",
      "custom-rule:r-two",
      "custom-rule:r-one",
    ]);

    actions.setRuleOrder(["custom-rule:r-one", "custom-rule:r-two"]);
    expect(getState().ruleOrder).toContain("custom-rule:r-disabled");

    actions.setRuleOrder([]);
    expect(getState().ruleOrder).toEqual([]);

    const beforeMissing = getState();
    actions.removeCustomProxyGroup("does-not-exist");
    expect(getState()).toBe(beforeMissing);

    actions.updateCustomProxyGroup("g-active", { name: "Active Renamed" });
    expect(getState().builtinRuleEdits).toEqual({
      "module:ai:openai": { enabled: false },
    });
  });

  it("unchecks regionGroups and removes all sibling region sub-groups of that source without touching standalone or other sources, and does not sync source.remark on region rename", () => {
    const { actions, getState } = createHarness({
      sources: [
        {
          id: "s1",
          type: "url",
          content: "https://one.example/sub",
          remark: "赔钱",
          standaloneGroup: true,
          regionGroups: true,
        },
        {
          id: "s2",
          type: "url",
          content: "https://two.example/sub",
          remark: "专线",
          regionGroups: true,
        },
      ],
      nodes: [
        { name: "🇺🇸 US-01", _sourceIds: ["s1"], type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" },
        { name: "🇭🇰 HK-01", _sourceIds: ["s1"], type: "ss", server: "1.1.1.2", port: 443, cipher: "aes-128-gcm", password: "p" },
        { name: "🇯🇵 JP-01", _sourceIds: ["s2"], type: "ss", server: "1.1.1.3", port: 443, cipher: "aes-128-gcm", password: "p" },
      ],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 赔钱", emoji: "📦", groupType: "select" },
        { id: "source-region-group:s1:us", sourceId: "s1", sourceRegion: "us", name: "🇺🇸 赔钱-美国", emoji: "🇺🇸", groupType: "url-test" },
        { id: "source-region-group:s1:hk", sourceId: "s1", sourceRegion: "hk", name: "🇭🇰 赔钱-香港", emoji: "🇭🇰", groupType: "url-test" },
        { id: "source-region-group:s2:jp", sourceId: "s2", sourceRegion: "jp", name: "🇯🇵 专线-日本", emoji: "🇯🇵", groupType: "url-test" },
      ],
      customRules: [
        rule({ id: "r-us", target: "🇺🇸 赔钱-美国" }),
        rule({ id: "r-hk", target: { kind: "custom", id: "source-region-group:s1:hk" } }),
        rule({ id: "r-main", target: "📦 赔钱" }),
      ],
    });

    actions.updateCustomProxyGroup("source-region-group:s1:us", { name: "🇺🇸 赔钱-美西" });
    expect(getState().sources[0].remark).toBe("赔钱");
    expect(getState().customRules[0].target).toBe("🇺🇸 赔钱-美西");

    actions.removeCustomProxyGroup("source-region-group:s1:us");
    expect(getState().sources[0]).toMatchObject({
      id: "s1",
      remark: "赔钱",
      standaloneGroup: true,
      regionGroups: false,
    });
    expect(getState().sources[1]).toMatchObject({
      id: "s2",
      regionGroups: true,
    });
    expect(getState().customProxyGroups.map((g: { id: string }) => g.id)).toEqual([
      "source-group:s1",
      "source-region-group:s2:jp",
    ]);
    expect(getState().customRules).toEqual([
      expect.objectContaining({ id: "r-main", target: "📦 赔钱" }),
    ]);
  });
});

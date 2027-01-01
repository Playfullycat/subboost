import { describe, expect, it, vi } from "vitest";
import { createSettingsActions } from "./settings-actions";

function createStore(initial: Record<string, unknown> = {}) {
  let state = { ...initial };
  const set = vi.fn((next: any) => {
    const patch = typeof next === "function" ? next(state) : next;
    state = { ...state, ...patch };
  });
  const setAndGenerateConfig = vi.fn((updater: any) => {
    state = { ...state, ...updater(state) };
  });
  const get = vi.fn(() => state);
  return { get, set, setAndGenerateConfig, state: () => state };
}

describe("config store settings actions", () => {
  it("updates generated config settings through the generation path", () => {
    const store = createStore();
    const actions = createSettingsActions(store.set as any, store.get as any, store.setAndGenerateConfig as any);

    actions.setDnsYaml("dns: {}");
    actions.setMixedPort(7890);
    actions.setAllowLan(true);
    actions.setTestUrl("https://cp.cloudflare.com/generate_204");
    actions.setTestInterval(600);
    actions.setRuleProviderBaseUrl("https://rules.example.com");
    actions.setNodeNameFilter({
      enabled: true,
      excludeRegexes: ["  expire  ", "expire", ""],
    });
    actions.setCnIpNoResolve(true);
    actions.setExperimentalCnUseCnRuleSet(1 as unknown as boolean);

    expect(store.state()).toEqual({
      dnsYaml: "dns: {}",
      mixedPort: 7890,
      allowLan: true,
      testUrl: "https://cp.cloudflare.com/generate_204",
      testInterval: 600,
      ruleProviderBaseUrl: "https://rules.example.com",
      nodeNameFilter: {
        enabled: true,
        excludeRegexes: ["expire"],
      },
      cnIpNoResolve: true,
      experimentalCnUseCnRuleSet: true,
    });
    expect(store.setAndGenerateConfig).toHaveBeenCalledTimes(9);
    expect(store.set).not.toHaveBeenCalled();
  });

  it("rejects invalid node-name filters before updating generated config", () => {
    const store = createStore();
    const actions = createSettingsActions(
      store.set as any,
      store.get as any,
      store.setAndGenerateConfig as any
    );

    expect(() =>
      actions.setNodeNameFilter({
        enabled: true,
        excludeRegexes: ["("],
      })
    ).toThrow("第 1 行");
    expect(store.state()).toEqual({});
  });

  it("re-syncs per-source region sub-groups when setNodeNameFilter changes effective nodes", () => {
    const store = createStore({
      sources: [
        {
          id: "s1",
          type: "url",
          content: "https://example.com/sub",
          remark: "赔钱",
          standaloneGroup: true,
          regionGroups: true,
        },
      ],
      nodes: [
        { name: "🇺🇸 US-01", _originName: "🇺🇸 US-01", _sourceIds: ["s1"] },
        { name: "🇯🇵 JP-01", _originName: "🇯🇵 JP-01", _sourceIds: ["s1"] },
      ],
      customProxyGroups: [
        { id: "source-group:s1", sourceId: "s1", name: "📦 赔钱", emoji: "📦", groupType: "select" },
        { id: "source-region-group:s1:us", sourceId: "s1", sourceRegion: "us", name: "🇺🇸 赔钱-美国", emoji: "🇺🇸", groupType: "url-test" },
        { id: "source-region-group:s1:jp", sourceId: "s1", sourceRegion: "jp", name: "🇯🇵 赔钱-日本", emoji: "🇯🇵", groupType: "url-test" },
      ],
      proxyGroupNameOverrides: {},
      dialerProxyGroups: [],
      customRules: [],
      customRuleSets: [],
      builtinRuleEdits: {},
      groupListeners: [],
      proxyGroupAdvanced: {},
      enabledProxyGroups: ["select", "final"],
      hiddenProxyGroups: [],
      ruleOrder: [],
      experimentalCnUseCnRuleSet: false,
      cnIpNoResolve: true,
      ruleProviderBaseUrl: "https://rules.example.com",
    });
    const actions = createSettingsActions(
      store.set as any,
      store.get as any,
      store.setAndGenerateConfig as any
    );

    actions.setNodeNameFilter({
      enabled: true,
      excludeRegexes: ["JP-01"],
    });
    expect((store.state().customProxyGroups as Array<{ name: string }>).map((g) => g.name)).toEqual([
      "📦 赔钱",
      "🇺🇸 赔钱-美国",
    ]);

    actions.setNodeNameFilter({
      enabled: false,
      excludeRegexes: ["JP-01"],
    });
    expect((store.state().customProxyGroups as Array<{ name: string }>).map((g) => g.name)).toEqual([
      "📦 赔钱",
      "🇺🇸 赔钱-美国",
      "🇯🇵 赔钱-日本",
    ]);
  });
});

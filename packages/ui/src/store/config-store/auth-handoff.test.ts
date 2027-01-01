import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialState } from "./definitions";
import {
  AUTH_CONFIG_HANDOFF_STORAGE_NAME,
  captureAuthConfigHandoff,
  consumeAuthConfigHandoff,
  hasAuthConfigHandoff,
} from "./auth-handoff";

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    values,
  };
}

function installStorage(storage: ReturnType<typeof createStorage> | null) {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { sessionStorage: storage },
  });
}

function meaningfulState(overrides: Record<string, unknown> = {}) {
  return {
    ...structuredClone(initialState),
    sources: [
      {
        id: "source-1",
        type: "url",
        content: "https://example.com/sub",
        name: "Source",
        lastParsedContent: "https://example.com/sub",
        lastParsedTag: "A",
        lastParsedNameTemplate: "{tag}-{name}",
        tag: "A",
        nameTemplate: "{tag}-{name}",
        useProxyProviders: true,
        userinfoUrl: "https://example.com/userinfo",
        userinfoUserAgent: "Clash.Meta",
        parsed: true,
        nodeCount: 2,
        subscriptionUserInfo: { download: 1, total: 2 },
      },
    ],
    nodes: [{ name: "Node A" }],
    nodeNameFilter: { enabled: true, excludeRegexes: ["expire", "test"] },
    deletedNodeNames: ["Gone"],
    deletedNodes: [{ originName: "Gone", name: "Gone" }],
    customRules: [{ id: "rule-1", type: "DOMAIN", value: "example.com", target: "Proxy" }],
    customProxyGroups: [{ id: "custom-1", name: "Custom", emoji: "", groupType: "select" }],
    proxyGroupAdvanced: { ai: { includeRegex: "AI" } },
    proxyGroupAdvancedModeEnabled: true,
    customRuleSets: [{ id: "custom-ai", name: "Custom AI", behavior: "domain", path: "geosite/custom-ai.mrs", target: "🤖 Labs" }],
    builtinRuleEdits: { "module:ai:openai": { enabled: false } },
    dialerProxyGroups: [{ id: "dialer-1", name: "Relay", relayNodes: ["Node A"], targetNodes: [] }],
    proxyGroupNameOverrides: { ai: "Labs" },
    proxyGroupOrder: ["module:ai"],
    ruleOrder: ["module:ai:openai"],
    moduleRuleEditWarningAccepted: true,
    appliedTemplateId: "template-1",
    template: "full",
    enabledProxyGroups: ["select", "auto", "ai"],
    hiddenProxyGroups: ["youtube"],
    dnsYaml: "dns: {}",
    mixedPort: 7891,
    allowLan: true,
    testUrl: "https://test.example.com",
    testInterval: 600,
    ruleProviderBaseUrl: "https://rules.example.com",
    cnIpNoResolve: false,
    experimentalCnUseCnRuleSet: true,
    listenerPorts: { "Node A": 41000 },
    groupListeners: [{ id: "gl-1", target: { kind: "module", id: "auto" }, port: 7891 }],
    ...overrides,
  } as any;
}

describe("auth config handoff", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    delete (globalThis as any).window;
  });

  it("does nothing when session storage is unavailable", () => {
    expect(hasAuthConfigHandoff()).toBe(false);
    expect(consumeAuthConfigHandoff()).toBeNull();
    expect(() => captureAuthConfigHandoff(meaningfulState())).not.toThrow();

    installStorage(null);
    expect(hasAuthConfigHandoff()).toBe(false);
    expect(consumeAuthConfigHandoff()).toBeNull();

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        get sessionStorage() {
          throw new Error("blocked");
        },
      },
    });

    expect(hasAuthConfigHandoff()).toBe(false);
    expect(consumeAuthConfigHandoff()).toBeNull();
  });

  it("removes stored handoff when the config has no meaningful changes", () => {
    const storage = createStorage({ [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: "old" });
    installStorage(storage);

    captureAuthConfigHandoff(structuredClone(initialState) as any);

    expect(storage.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("captures and consumes a meaningful config snapshot", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const storage = createStorage();
    installStorage(storage);

    captureAuthConfigHandoff(meaningfulState());
    expect(storage.setItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME, expect.any(String));
    expect(hasAuthConfigHandoff()).toBe(true);

    const consumed = consumeAuthConfigHandoff();

    expect(consumed).toMatchObject({
      sources: [
        expect.objectContaining({
          id: "source-1",
          type: "url",
          content: "https://example.com/sub",
          useProxyProviders: true,
          subscriptionUserInfo: { download: 1, total: 2 },
        }),
      ],
      nodes: [{ name: "Node A" }],
      nodeNameFilter: { enabled: true, excludeRegexes: ["expire", "test"] },
      deletedNodeNames: ["Gone"],
      deletedNodes: [{ originName: "Gone", name: "Gone" }],
      template: "full",
      enabledProxyGroups: ["select", "auto", "ai"],
      hiddenProxyGroups: ["youtube"],
      customRules: [{ id: "rule-1", type: "DOMAIN", value: "example.com", target: "Proxy" }],
      customProxyGroups: [{ id: "custom-1", name: "Custom", emoji: "", groupType: "select" }],
      proxyGroupAdvanced: { ai: { includeRegex: "AI" } },
      proxyGroupAdvancedModeEnabled: true,
      customRuleSets: [{ id: "custom-ai", name: "Custom AI", behavior: "domain", path: "geosite/custom-ai.mrs", target: "🤖 Labs" }],
      builtinRuleEdits: { "module:ai:openai": { enabled: false } },
      proxyGroupNameOverrides: { ai: "Labs" },
      proxyGroupOrder: ["module:ai"],
      ruleOrder: ["module:ai:openai"],
      moduleRuleEditWarningAccepted: true,
      appliedTemplateId: "template-1",
      dnsYaml: "dns: {}",
      mixedPort: 7891,
      allowLan: true,
      testUrl: "https://test.example.com",
      testInterval: 600,
      ruleProviderBaseUrl: "https://rules.example.com",
      cnIpNoResolve: false,
      experimentalCnUseCnRuleSet: true,
      listenerPorts: { "Node A": 41000 },
      groupListeners: [{ id: "gl-1", target: { kind: "module", id: "auto" }, port: 7891 }],
    });
    expect(storage.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);
  });

  it("falls back to empty captured sources when the current source list is malformed", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const storage = createStorage();
    installStorage(storage);

    captureAuthConfigHandoff(meaningfulState({ sources: [{ id: "bad", type: "bad", content: "x" }], nodes: [{ name: "Node A" }] }));
    const consumed = consumeAuthConfigHandoff();

    expect(consumed).toMatchObject({
      sources: [],
      nodes: [{ name: "Node A" }],
    });
  });

  it("cleans up expired, malformed, and unwritable handoff data", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_700_001);
    const expired = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: meaningfulState(),
      }),
    });
    installStorage(expired);
    expect(hasAuthConfigHandoff()).toBe(false);
    expect(expired.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);

    const malformed = createStorage({ [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: "{bad" });
    installStorage(malformed);
    expect(consumeAuthConfigHandoff()).toBeNull();
    expect(malformed.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);

    const wrongVersion = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({ version: 99, createdAt: Date.now(), state: {} }),
    });
    installStorage(wrongVersion);
    expect(hasAuthConfigHandoff()).toBe(false);
    expect(wrongVersion.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);

    const invalidCreatedAt = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({ version: 1, createdAt: "now", state: {} }),
    });
    installStorage(invalidCreatedAt);
    expect(hasAuthConfigHandoff()).toBe(false);
    expect(invalidCreatedAt.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);

    const unwritable = createStorage();
    unwritable.setItem.mockImplementationOnce(() => {
      throw new Error("quota");
    });
    installStorage(unwritable);
    captureAuthConfigHandoff(meaningfulState());
    expect(unwritable.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);

    const unreadable = createStorage();
    unreadable.getItem.mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    installStorage(unreadable);
    expect(consumeAuthConfigHandoff()).toBeNull();
    expect(unreadable.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);
  });

  it("normalizes only valid fields from stored state", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const storage = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: {
          sources: [{ id: "bad", type: "bad", content: "x" }],
          nodes: [{ name: "Node" }, "bad"],
          nodeNameFilter: {
            enabled: true,
            excludeRegexes: ["  expire  ", "expire", "", 42],
          },
          deletedNodeNames: ["Gone", 1],
          deletedNodes: [{ originName: "Gone" }],
          template: "bad",
          enabledProxyGroups: ["select", 1],
          hiddenProxyGroups: "bad",
          customProxyGroups: [{ id: "custom" }],
          proxyGroupAdvancedModeEnabled: true,
          customRuleSets: [
            {
              id: "custom-ai",
              name: "Custom AI",
              behavior: "domain",
              path: "geosite/custom-ai.mrs",
              target: "Labs",
            },
          ],
          builtinRuleEdits: { "module:ai:openai": { enabled: false } },
          customRules: [{ id: "rule" }],
          dialerProxyGroups: [{ id: "dialer" }],
          proxyGroupNameOverrides: { ai: "Labs", bad: 1 },
          proxyGroupOrder: ["module:ai", 1],
          ruleOrder: ["rule", 2],
          moduleRuleEditWarningAccepted: false,
          appliedTemplateId: null,
          dnsYaml: "dns: {}",
          mixedPort: 7890,
          allowLan: true,
          testUrl: "https://test.example.com",
          testInterval: Number.NaN,
          ruleProviderBaseUrl: "https://rules.example.com",
          cnIpNoResolve: false,
          experimentalCnUseCnRuleSet: true,
          listenerPorts: { A: 41000, B: Number.NaN },
        },
      }),
    });
    installStorage(storage);

    const consumed = consumeAuthConfigHandoff();

    expect(consumed).toEqual({
      nodeNameFilter: { enabled: false, excludeRegexes: [] },
      sharedHealthChecks: false,
      deletedNodeNames: ["Gone"],
      deletedNodes: [{ originName: "Gone" }],
      enabledProxyGroups: ["select"],
      customProxyGroups: [],
      proxyGroupAdvancedModeEnabled: true,
      customRuleSets: [
        {
          id: "custom-ai",
          name: "Custom AI",
          behavior: "domain",
          path: "geosite/custom-ai.mrs",
          target: "Labs",
        },
      ],
      builtinRuleEdits: { "module:ai:openai": { enabled: false } },
      customRules: [{ id: "rule" }],
      dialerProxyGroups: [{ id: "dialer" }],
      proxyGroupOrder: ["module:ai"],
      ruleOrder: ["rule"],
      moduleRuleEditWarningAccepted: false,
      appliedTemplateId: null,
      dnsYaml: "dns: {}",
      mixedPort: 7890,
      allowLan: true,
      testUrl: "https://test.example.com",
      ruleProviderBaseUrl: "https://rules.example.com",
      cnIpNoResolve: false,
      experimentalCnUseCnRuleSet: true,
    });
  });

  it("preserves a disabled keep-only draft and its switches across authentication", () => {
    installStorage(createStorage());
    const nodeNameFilter = { enabled: false, includeEnabled: false, excludeEnabled: true, includeRegexes: ["日本"], excludeRegexes: [] };
    captureAuthConfigHandoff({ ...structuredClone(initialState), nodeNameFilter });
    expect(consumeAuthConfigHandoff()?.nodeNameFilter).toEqual(nodeNameFilter);
  });

  it("normalizes valid sources while dropping invalid optional source fields", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const storage = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: {
          sources: [
            {
              id: "source-1",
              type: "url",
              content: "https://example.com/sub",
              remark: "   ",
              standaloneGroup: false,
              parsed: "yes",
              nodeCount: Number.NaN,
              subscriptionUserInfo: "bad",
            },
          ],
        },
      }),
    });
    installStorage(storage);

    const consumed = consumeAuthConfigHandoff();

    expect(consumed).toEqual({
      sources: [{ id: "source-1", type: "url", content: "https://example.com/sub" }],
      sharedHealthChecks: false,
      nodeNameFilter: { enabled: false, excludeRegexes: [] },
    });
  });

  it("captures and restores remark and standaloneGroup while syncing source-bound proxy groups", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const storage = createStorage();
    installStorage(storage);

    captureAuthConfigHandoff({
      ...structuredClone(initialState),
      sources: [
        {
          id: "s1",
          type: "url",
          content: "",
          remark: "  主力机场  ",
          standaloneGroup: true,
        },
        {
          id: "s2",
          type: "yaml",
          content: "",
          remark: "仅备注",
        },
      ],
      customProxyGroups: [
        {
          id: "source-group:s1",
          sourceId: "s1",
          name: "🚀 旧名",
          emoji: "🚀",
          groupType: "url-test",
          advanced: { includeRegex: "HK", sourceIds: ["s1"] },
        },
        {
          id: "source-group:orphan",
          sourceId: "orphan",
          name: "📦 孤儿组",
          emoji: "📦",
          groupType: "select",
        },
        {
          id: "user-1",
          name: "🧩 用户组",
          emoji: "🧩",
          groupType: "select",
        },
      ],
      dialerProxyGroups: [
        {
          id: "d1",
          name: "🚀 主力机场",
          type: "select",
          relayNodes: ["DIRECT"],
          targetNodes: [],
        },
      ],
    } as any);

    const consumed = consumeAuthConfigHandoff();

    expect(consumed?.sources).toEqual([
      {
        id: "s1",
        type: "url",
        content: "",
        remark: "主力机场",
        standaloneGroup: true,
      },
      {
        id: "s2",
        type: "yaml",
        content: "",
        remark: "仅备注",
      },
    ]);
    expect(consumed?.customProxyGroups).toEqual([
      expect.objectContaining({
        id: "source-group:s1",
        sourceId: "s1",
        name: "🚀 主力机场 (2)",
        emoji: "🚀",
        groupType: "url-test",
        advanced: { includeRegex: "HK", sourceIds: ["s1"] },
      }),
      expect.objectContaining({
        id: "user-1",
        name: "🧩 用户组",
      }),
    ]);
    expect(consumed?.proxyGroupAdvancedModeEnabled).toBe(false);

    const synthesizedStorage = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: {
          sources: [
            {
              id: "s-only",
              type: "nodes",
              content: "ss://node",
              remark: "直连节点",
              standaloneGroup: true,
            },
          ],
        },
      }),
    });
    installStorage(synthesizedStorage);

    const synthesized = consumeAuthConfigHandoff();
    expect(synthesized?.customProxyGroups).toEqual([
      expect.objectContaining({
        id: "source-group:s-only",
        sourceId: "s-only",
        name: "📦 直连节点",
      }),
    ]);
    expect(synthesized?.proxyGroupAdvancedModeEnabled).toBe(true);
  });

  it("handles empty storage checks, non-record envelopes, malformed source arrays, and unreadable checks", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const empty = createStorage();
    installStorage(empty);
    expect(hasAuthConfigHandoff()).toBe(false);

    captureAuthConfigHandoff({
      ...structuredClone(initialState),
      enabledProxyGroups: ["select"],
    } as any);
    expect(hasAuthConfigHandoff()).toBe(true);
    expect(consumeAuthConfigHandoff()?.enabledProxyGroups).toEqual(["select"]);

    const nonRecordState = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: null,
      }),
    });
    installStorage(nonRecordState);
    expect(consumeAuthConfigHandoff()).toBeNull();

    const nonArraySources = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: {
          sources: "invalid",
        },
      }),
    });
    installStorage(nonArraySources);
    expect(consumeAuthConfigHandoff()?.sources).toBeUndefined();

    const primitiveSourceItem = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: {
          sources: ["bad-item"],
        },
      }),
    });
    installStorage(primitiveSourceItem);
    expect(consumeAuthConfigHandoff()?.sources).toBeUndefined();

    const namelessDialerWithSources = createStorage({
      [AUTH_CONFIG_HANDOFF_STORAGE_NAME]: JSON.stringify({
        version: 1,
        createdAt: 1_700_000_000_000,
        state: {
          sources: [{ id: "s1", type: "url", content: "https://example.com/sub", standaloneGroup: true }],
          dialerProxyGroups: [{ id: "d1" }],
        },
      }),
    });
    installStorage(namelessDialerWithSources);
    expect(consumeAuthConfigHandoff()?.customProxyGroups).toHaveLength(1);

    const throwingCheck = createStorage();
    throwingCheck.getItem.mockImplementationOnce(() => {
      throw new Error("denied");
    });
    installStorage(throwingCheck);
    expect(hasAuthConfigHandoff()).toBe(false);
    expect(throwingCheck.removeItem).toHaveBeenCalledWith(AUTH_CONFIG_HANDOFF_STORAGE_NAME);
  });

  it("captures userAgent and regionGroups as meaningful config and syncs region sub-groups from effectiveNodes on restore", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const uaOnlyStorage = createStorage();
    installStorage(uaOnlyStorage);

    captureAuthConfigHandoff({
      ...structuredClone(initialState),
      sources: [
        { id: "1", type: "url", content: "", userAgent: "  clash-verge/v2.5.2  " },
        { id: "2", type: "yaml", content: "", userAgent: "ignored-non-url" as never },
      ],
    } as any);
    expect(hasAuthConfigHandoff()).toBe(true);
    expect(consumeAuthConfigHandoff()?.sources).toEqual([
      { id: "1", type: "url", content: "", userAgent: "clash-verge/v2.5.2" },
      { id: "2", type: "yaml", content: "" },
    ]);

    const regionStorage = createStorage();
    installStorage(regionStorage);
    captureAuthConfigHandoff({
      ...structuredClone(initialState),
      sources: [
        {
          id: "s1",
          type: "url",
          content: "",
          remark: "赔钱",
          regionGroups: true,
        },
      ],
      nodes: [
        { name: "🇺🇸 US-01", _originName: "🇺🇸 US-01", _sourceIds: ["s1"] },
        { name: "🇯🇵 JP-Excluded", _originName: "🇯🇵 JP-Excluded", _sourceIds: ["s1"] },
      ],
      nodeNameFilter: {
        enabled: true,
        excludeRegexes: ["JP-Excluded"],
      },
    } as any);

    const restored = consumeAuthConfigHandoff();
    expect(restored?.sources).toEqual([
      { id: "s1", type: "url", content: "", remark: "赔钱", regionGroups: true },
    ]);
    expect(restored?.customProxyGroups).toEqual([
      expect.objectContaining({
        id: "source-region-group:s1:us",
        sourceId: "s1",
        sourceRegion: "us",
        name: "🇺🇸 赔钱-美国",
      }),
    ]);
  });
});

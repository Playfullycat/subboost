import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedNode } from "@subboost/core/types/node";
import { useUIStore } from "@subboost/ui/store/ui-store";
import { UnsavedPrompt, getDraftSignature } from "./unsaved-prompt";
import { useEditingSubscriptionLoader } from "./use-editing-subscription-loader";

const mocks = vi.hoisted(() => {
  const bag: {
    effectCleanups: Array<() => void>;
    storeState: any;
    editRef: { current: string | null };
    stateSetters: Array<ReturnType<typeof vi.fn>>;
  } = {
    effectCleanups: [],
    storeState: {},
    editRef: { current: null },
    stateSetters: [],
  };

  const useConfigStore = vi.fn() as any;
  useConfigStore.getState = vi.fn(() => bag.storeState);
  useConfigStore.setState = vi.fn((updater: any) => {
    const patch = typeof updater === "function" ? updater(bag.storeState) : updater;
    bag.storeState = { ...bag.storeState, ...patch };
    return bag.storeState;
  });

  return {
    bag,
    useState: vi.fn((initial: unknown) => {
      const setter = vi.fn();
      bag.stateSetters.push(setter);
      return [initial, setter];
    }),
    useEffect: vi.fn((effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (typeof cleanup === "function") bag.effectCleanups.push(cleanup);
    }),
    useConfigStore,
    captureAuthConfigHandoff: vi.fn(),
    toast: vi.fn(),
    parseSubscription: vi.fn(),
  };
});

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: mocks.useState,
  useRef: () => mocks.bag.editRef,
  useEffect: mocks.useEffect,
}));

vi.mock("@subboost/ui/store/config-store", () => ({
  useConfigStore: mocks.useConfigStore,
}));

vi.mock("@subboost/ui/store/config-store/auth-handoff", () => ({
  captureAuthConfigHandoff: mocks.captureAuthConfigHandoff,
}));

vi.mock("@subboost/ui/components/ui/toaster", () => ({
  toast: mocks.toast,
}));

vi.mock("@subboost/core/parser", () => ({
  parseSubscription: mocks.parseSubscription,
}));

function node(name: string, extra: Record<string, unknown> = {}): ParsedNode {
  return {
    name,
    type: "ss",
    server: `${name.toLowerCase()}.example.com`,
    port: 443,
    cipher: "aes-128-gcm",
    password: "secret",
    ...extra,
  } as unknown as ParsedNode;
}

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn(async () => body),
  } as unknown as Response;
}

async function flushAsync() {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
}

function makeOptions(overrides: Record<string, unknown> = {}) {
  return {
    editSubscriptionId: "sub-1",
    loadSubscription: vi.fn(),
    loginHref: "/login",
    setCopied: vi.fn(),
    setEditingSubscription: vi.fn(),
    setStoreSources: vi.fn(),
    setSubscriptionName: vi.fn(),
    setSubscriptionUrl: vi.fn(),
    ...overrides,
  } as any;
}

function resetStoreState(overrides: Record<string, unknown> = {}) {
  const reset = vi.fn();
  const generateConfig = vi.fn();
  mocks.bag.storeState = {
    reset,
    generateConfig,
    sources: [],
    enabledProxyGroups: ["select", "auto", "ai"],
    customRuleSets: [],
    builtinRuleEdits: {},
    proxyGroupNameOverrides: {},
    experimentalCnUseCnRuleSet: false,
    cnIpNoResolve: true,
    proxyGroupAdvanced: {},
    proxyGroupOrder: [],
    ruleOrder: [],
    nodeNameFilter: { enabled: false, excludeRegexes: [] },
    ...overrides,
  };
  return { reset, generateConfig };
}

describe("useEditingSubscriptionLoader", () => {
  let originalWindow: typeof globalThis.window | undefined;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.bag.effectCleanups = [];
    mocks.bag.stateSetters = [];
    mocks.bag.editRef.current = null;
    resetStoreState();
    originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { location: { href: "" } },
    });
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.parseSubscription.mockReturnValue({ nodes: [], errors: [], totalParsed: 0, totalFailed: 0 });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: originalWindow,
    });
  });

  it.each([null, "sub-1"])("waits for authentication and skips absent edit IDs (%s)", async (id) => {
    const options = makeOptions({ editSubscriptionId: id, authChecked: false });

    const isLoading = useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(isLoading).toBe(false);
    expect(options.loadSubscription).not.toHaveBeenCalled();
    expect(mocks.useConfigStore.setState).not.toHaveBeenCalled();
  });

  it("clears draft and labels when navigating away from editing", () => {
    mocks.bag.editRef.current = "sub-1";
    const options = makeOptions({ editSubscriptionId: null });
    useEditingSubscriptionLoader(options);
    expect(mocks.bag.storeState.reset).toHaveBeenCalledOnce();
    expect(options.setEditingSubscription).toHaveBeenCalledWith(null);
    expect(options.setSubscriptionName).toHaveBeenCalledWith("");
    expect(options.setSubscriptionUrl).toHaveBeenCalledWith("");
  });

  it("captures the draft and redirects to login on 401", async () => {
    const options = makeOptions({
      loadSubscription: vi.fn(async () => response(401, { error: "login required" })),
      loginHref: "/login?next=/",
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(mocks.captureAuthConfigHandoff).toHaveBeenCalledWith(mocks.bag.storeState);
    expect(globalThis.window.location.href).toBe("/login?next=/");
    expect(mocks.useConfigStore.setState).not.toHaveBeenCalled();
  });

  it("hydrates a saved subscription config into the editor store", async () => {
    const { reset, generateConfig } = resetStoreState({
      enabledProxyGroups: ["select", "auto", "ai", "youtube"],
    });
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-1",
            token: "token-1",
            name: "Saved",
            autoUpdateInterval: 7200,
            urls: ["https://example.com/sub"],
            nodes: [
              node("Remote", {
                _sourceIds: ["source-url"],
              }),
              node("Deleted"),
            ],
            config: {
              sources: [
                {
                  id: "source-url",
                  type: "url",
                  content: " https://example.com/sub ",
                  tag: "TAG",
                  nameTemplate: "{tag}-{name}",
                  useProxyProviders: true,
                  userinfoUrl: " https://example.com/userinfo ",
                  userinfoUserAgent: " Clash.Meta ",
                  subscriptionUserInfo: { upload: 1024, download: -1, total: 4096 },
                },
              ],
              deletedNodes: [{ originName: "Deleted", name: "Deleted" }],
              deletedNodeNames: ["Legacy", "Deleted"],
              template: "full",
              enabledGroups: ["select", "auto", "ai", "youtube"],
              hiddenProxyGroups: ["youtube"],
              customRules: [
                { id: "disabled-target", type: "DOMAIN", value: "disabled.example.com", target: { kind: "custom", id: "custom-1" } },
                { id: "active-target", type: "DOMAIN", value: "example.com", target: "DIRECT" },
              ],
              customProxyGroups: [{ id: "custom-1", name: "Custom", emoji: "", groupType: "select", enabled: false }],
              customRuleSets: [
                {
                  id: "custom-ai",
                  name: "Custom AI",
                  behavior: "domain",
                  path: "geosite/custom-ai.mrs",
                  target: "🤖 Labs",
                },
              ],
              builtinRuleEdits: { "module:ai:openai": { enabled: false } },
              moduleRuleEditWarningAccepted: true,
              dialerProxyGroups: [{ id: "dialer-1", name: "Relay", relayNodes: ["Remote"], targetNodes: [] }],
              proxyGroupNameOverrides: { ai: "Labs" },
              ruleOrder: ["custom-rule:disabled-target", "custom-rule:active-target"],
              proxyGroupOrder: ["module:ai", "module:ai", ""],
              listenerPorts: { Remote: 41000, Deleted: 41001 },
              appliedTemplateId: "template-1",
              dnsYaml: "dns: {}",
              ruleProviderBaseUrl: "https://rules.example.com",
              testUrl: "https://test.example.com",
              testInterval: 600,
              cnIpNoResolve: false,
              experimentalCnUseCnRuleSet: true,
              smartNodeMatchingEnabled: false,
              nodeNameFilter: {
                enabled: true,
                excludeRegexes: ["^Remote$"],
              },
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(reset).toHaveBeenCalled();
    expect(generateConfig).toHaveBeenCalled();
    expect(options.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "source-url",
        type: "url",
        content: "https://example.com/sub",
        parsed: true,
        parsing: false,
        nodeCount: 1,
        useProxyProviders: true,
        userinfoUrl: "https://example.com/userinfo",
        userinfoUserAgent: "Clash.Meta",
        subscriptionUserInfo: { upload: 1024, total: 4096 },
      }),
    ]);
    expect(mocks.bag.storeState).toMatchObject({
      nodes: [expect.objectContaining({ name: "Remote", _originName: "Remote", _sourceIds: ["source-url"] })],
      deletedNodeNames: ["Deleted", "Legacy"],
      template: "full",
      enabledProxyGroups: ["select", "auto", "ai"],
      hiddenProxyGroups: ["youtube"],
      customProxyGroups: [
        { id: "custom-1", name: "Custom", emoji: "", groupType: "select", enabled: false, advanced: {} },
      ],
      ruleOrder: ["custom-rule:disabled-target", "custom-rule:active-target", "custom-rule-set:custom-ai"],
      proxyGroupAdvancedModeEnabled: true,
      customRuleSets: [
        {
          id: "custom-ai",
          name: "Custom AI",
          behavior: "domain",
          path: "geosite/custom-ai.mrs",
          target: "🤖 Labs",
        },
      ],
      builtinRuleEdits: { "module:ai:openai": { enabled: false } },
      moduleRuleEditWarningAccepted: true,
      proxyGroupNameOverrides: { ai: "Labs" },
      proxyGroupOrder: ["module:ai"],
      listenerPorts: { Remote: 41000 },
      appliedTemplateId: "template-1",
      nodeNameFilter: {
        enabled: true,
        excludeRegexes: ["^Remote$"],
      },
      dnsYaml: "dns: {}",
      ruleProviderBaseUrl: "https://rules.example.com",
      testUrl: "https://test.example.com",
      testInterval: 600,
      cnIpNoResolve: false,
      experimentalCnUseCnRuleSet: true,
    });
    expect(options.setEditingSubscription).toHaveBeenCalledWith({
      id: "sub-1",
      token: "token-1",
      name: "Saved",
      autoUpdateInterval: 7200,
      smartNodeMatchingEnabled: false,
    });
    expect(options.setSubscriptionName).toHaveBeenCalledWith("Saved");
    expect(options.setSubscriptionUrl).toHaveBeenCalledWith("");
    expect(options.setCopied).toHaveBeenCalledWith(false);
  });

  it("falls back to URL sources when config sources are absent", async () => {
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-1",
            token: "token-1",
            name: "",
            urls: [" https://one.example/sub ", "https://two.example/sub"],
            nodes: [node("One"), node("Two")],
            config: {},
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(options.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({ id: "sub-url-1", type: "url", content: "https://one.example/sub", parsed: true }),
      expect.objectContaining({ id: "sub-url-2", type: "url", content: "https://two.example/sub", parsed: true }),
    ]);
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "节点来源信息缺失",
        variant: "warning",
      })
    );
    expect(options.setEditingSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "未命名订阅",
        autoUpdateInterval: null,
        smartNodeMatchingEnabled: true,
      })
    );
    expect(mocks.bag.storeState.nodeNameFilter).toEqual({
      enabled: false,
      excludeRegexes: [],
    });
  });

  it("hydrates single URL sources from the saved subscription info snapshot", async () => {
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-1",
            token: "token-1",
            name: "Saved Info",
            urls: ["https://one.example/sub"],
            nodes: [node("One", { _sourceIds: ["1"] })],
            subscriptionInfo: { upload: 1024, download: 2048, total: 4096, expire: 1893456000 },
            config: {
              sources: [{ id: "1", type: "url", content: "https://one.example/sub" }],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(options.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "1",
        type: "url",
        content: "https://one.example/sub",
        subscriptionUserInfo: { upload: 1024, download: 2048, total: 4096, expire: 1893456000 },
      }),
    ]);
  });

  it("restores per-source subscription info for one source among multiple saved sources", async () => {
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-1",
            token: "token-1",
            name: "Multi Saved Info",
            urls: ["https://one.example/sub", "https://two.example/sub"],
            nodes: [
              node("One", { _sourceIds: ["source-1"] }),
              node("Two", { _sourceIds: ["source-2"] }),
            ],
            subscriptionInfo: { upload: 10_000, download: 20_000, total: 100_000, expire: 1893456000 },
            config: {
              sources: [
                {
                  id: "source-1",
                  type: "url",
                  content: "https://one.example/sub",
                  subscriptionUserInfo: { upload: 1024, download: 2048, total: 4096, expire: 1893456000 },
                },
                {
                  id: "source-2",
                  type: "url",
                  content: "https://two.example/sub",
                },
              ],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(options.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "source-1",
        type: "url",
        content: "https://one.example/sub",
        subscriptionUserInfo: { upload: 1024, download: 2048, total: 4096, expire: 1893456000 },
      }),
      expect.objectContaining({
        id: "source-2",
        type: "url",
        content: "https://two.example/sub",
      }),
    ]);
    const restoredSources = options.setStoreSources.mock.calls[0][0];
    expect(restoredSources[1]).not.toHaveProperty("subscriptionUserInfo");
  });

  it("does not inherit another draft's non-url sources even when subscription urls match", async () => {
    const { reset, generateConfig } = resetStoreState({
      sources: [
        {
          id: "url-current",
          type: "url",
          content: " https://one.example/sub ",
          tag: "A",
          nameTemplate: "{tag}-{name}",
          useProxyProviders: true,
          userinfoUrl: " https://one.example/userinfo ",
          userinfoUserAgent: " Clash.Meta ",
          lastParsedTag: "A",
          lastParsedNameTemplate: "{tag}-{name}",
        },
        { id: "yaml-current", type: "yaml", content: "proxies: []", lastParsedContent: "proxies: []" },
        { id: "nodes-current", type: "nodes", content: "ss://node", lastParsedContent: "ss://node" },
      ],
      deletedNodes: [],
    });
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-1",
            token: "token-1",
            name: "Current Sources",
            autoUpdateInterval: 30.4,
            urls: ["https://one.example/sub"],
            nodes: [
              node("Active", { _sourceIds: ["url-current"] }),
              node("Gone", { _sourceIds: ["url-current"] }),
            ],
            config: {
              deletedNodeNames: ["Gone"],
              listenerPorts: { Active: 41000, Gone: 41001, Bad: "x", OutOfRange: 70000 },
              groupListeners: [
                { id: "gl-1", target: { kind: "module", id: "auto" }, port: 7891 },
                { id: "gl-2", target: { kind: "custom", id: "c1" }, port: 7892, enabled: false, allowLan: true },
                // 同目标重复与非法条目在恢复时丢弃
                { id: "gl-dup", target: { kind: "module", id: "auto" }, port: 7899 },
                { id: "gl-bad", target: { kind: "node", id: "n1" }, port: 7893 },
                { id: "gl-bad-port", target: { kind: "dialer", id: "d1" }, port: 70000 },
              ],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(reset).toHaveBeenCalled();
    expect(generateConfig).toHaveBeenCalled();
    expect(options.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "sub-url-1",
        type: "url",
        content: "https://one.example/sub",
        lastParsedContent: "https://one.example/sub",
      }),
    ]);
    expect(mocks.bag.storeState.nodes).toEqual([
      expect.objectContaining({ name: "Active", _originName: "Active" }),
    ]);
    expect(mocks.bag.storeState.deletedNodes).toEqual([{ originName: "Gone", name: "Gone" }]);
    expect(mocks.bag.storeState.listenerPorts).toEqual({ Active: 41000 });
    expect(mocks.bag.storeState.groupListeners).toEqual([
      { id: "gl-1", target: { kind: "module", id: "auto" }, port: 7891 },
      { id: "gl-2", target: { kind: "custom", id: "c1" }, port: 7892, enabled: false, allowLan: true },
    ]);
    expect(options.setEditingSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ autoUpdateInterval: 30, smartNodeMatchingEnabled: true })
    );
  });

  it("rebuilds config sources with stable and candidate ids", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1700000000000);
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-1",
            token: "token-1",
            urls: [],
            nodes: [node("A", { _sourceIds: ["source-b"] }), node("B", { _sourceIds: ["source-a"] })],
            config: {
              sources: [
                {
                  type: "url",
                  content: " https://b.example/sub ",
                  lastParsedContent: " https://b.example/last ",
                  lastParsedTag: "B",
                  lastParsedNameTemplate: "{name}",
                },
                {
                  type: "url",
                  content: " https://a.example/sub ",
                  userinfoUrl: "",
                  userinfoUserAgent: "",
                },
                { type: "yaml", content: "proxies: []" },
                { type: "nodes", content: "ss://node" },
                { id: "bad", type: "url", content: "" },
                { type: "bad", content: "ignored" },
              ],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(options.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "sub-src-1700000000000-0",
        type: "url",
        content: "https://b.example/sub",
        lastParsedContent: "https://b.example/last",
        lastParsedTag: "B",
        lastParsedNameTemplate: "{name}",
      }),
      expect.objectContaining({
        id: "sub-src-1700000000000-1",
        type: "url",
        content: "https://a.example/sub",
        lastParsedContent: "https://a.example/sub",
      }),
      expect.objectContaining({
        id: "sub-src-1700000000000-2",
        type: "yaml",
        content: "proxies: []",
      }),
      expect.objectContaining({
        id: "sub-src-1700000000000-3",
        type: "nodes",
        content: "ss://node",
      }),
    ]);
  });

  it("reports malformed subscription payloads through toast", async () => {
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: { id: "sub-1", name: "Broken" },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(mocks.toast).toHaveBeenCalledWith({
      title: "订阅数据不完整",
      variant: "destructive",
    });
    expect(options.setEditingSubscription).toHaveBeenCalledWith(null);
  });

  it("reports missing loaders, rejected loaders, and non-ok responses", async () => {
    const missingLoader = makeOptions({ loadSubscription: undefined });
    useEditingSubscriptionLoader(missingLoader);
    await flushAsync();
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "当前应用未配置订阅加载接口",
      variant: "destructive",
    });
    expect(missingLoader.setEditingSubscription).toHaveBeenCalledWith(null);

    vi.clearAllMocks();
    const rejectedLoader = makeOptions({
      loadSubscription: vi.fn(async () => {
        throw "network";
      }),
    });
    useEditingSubscriptionLoader(rejectedLoader);
    await flushAsync();
    expect(mocks.toast).toHaveBeenCalledWith({ title: "加载订阅失败", variant: "destructive" });

    vi.clearAllMocks();
    const nonOk = makeOptions({
      loadSubscription: vi.fn(async () => response(500, { error: "服务异常" })),
    });
    useEditingSubscriptionLoader(nonOk);
    await flushAsync();
    expect(mocks.toast).toHaveBeenCalledWith({ title: "服务异常", variant: "destructive" });
  });

  it.each(["cleanup", "draft", "json"])("discards stale loads after %s changes", async (change) => {
    let resolveLoad: (value: Response) => void = () => undefined;
    const options = makeOptions({
      loadSubscription: vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveLoad = resolve;
          })
      ),
    });

    useEditingSubscriptionLoader(options);
    expect(mocks.bag.effectCleanups).toHaveLength(1);
    if (change === "cleanup") mocks.bag.effectCleanups[0]();
    else if (change === "draft") mocks.bag.storeState.draftRevision = 1;
    resolveLoad(
      change === "json" ? { ...response(200, {}), json: async () => { mocks.bag.storeState.draftRevision = 1; return {}; } } as Response : response(200, {
        subscription: {
          id: "sub-1",
          token: "token-1",
          urls: [],
          nodes: [],
          config: {},
        },
      })
    );
    await flushAsync();

    expect(options.setEditingSubscription).not.toHaveBeenCalled();
    expect(mocks.useConfigStore.setState).not.toHaveBeenCalled();
    expect(mocks.bag.storeState.reset).not.toHaveBeenCalled();
    expect(options.setStoreSources).not.toHaveBeenCalled();
    expect(mocks.bag.stateSetters[0]).toHaveBeenCalledWith(true);
    if (change === "cleanup") expect(mocks.bag.stateSetters[0]).not.toHaveBeenCalledWith(false);
  });

  it("restores remark, standaloneGroup, and customProxyGroups sourceId and tracks dirty changes against the loaded snapshot", async () => {
    const listeners = new Map<string, EventListener>();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        location: { href: "" },
        addEventListener: vi.fn((type: string, listener: EventListener) => listeners.set(type, listener)),
        removeEventListener: vi.fn((type: string) => listeners.delete(type)),
      },
    });
    vi.stubGlobal("navigator", { webdriver: false });
    useUIStore.setState({ savedDraftSignature: null, unappliedInputCount: 0 });

    resetStoreState();
    const options = makeOptions({
      setStoreSources: vi.fn((sources) => {
        mocks.bag.storeState = { ...mocks.bag.storeState, sources };
      }),
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-standalone",
            token: "token-standalone",
            name: "Standalone Saved",
            urls: ["https://one.example/sub"],
            nodes: [node("NodeOne", { _sourceIds: ["source-1"] })],
            config: {
              sources: [
                {
                  id: "source-1",
                  type: "url",
                  content: "https://one.example/sub",
                  remark: "  主力机场  ",
                  standaloneGroup: true,
                },
                {
                  id: "source-2",
                  type: "yaml",
                  content: "proxies: []",
                  remark: "   ",
                  standaloneGroup: false,
                },
                {
                  id: "source-3",
                  type: "nodes",
                  content: "ss://node",
                },
              ],
              customProxyGroups: [
                {
                  id: "source-group:source-1",
                  sourceId: "source-1",
                  name: "📦 主力机场",
                  emoji: "📦",
                  memberSource: "filtered-nodes",
                  includeInGroupMembers: true,
                  groupType: "select",
                  advanced: { sourceIds: ["source-1"] },
                },
              ],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    const restoredSources = options.setStoreSources.mock.calls[0][0];
    expect(restoredSources[0]).toMatchObject({
      id: "source-1",
      remark: "主力机场",
      standaloneGroup: true,
    });
    expect(restoredSources[1]).not.toHaveProperty("remark");
    expect(restoredSources[1]).not.toHaveProperty("standaloneGroup");
    expect(restoredSources[2]).not.toHaveProperty("remark");
    expect(restoredSources[2]).not.toHaveProperty("standaloneGroup");
    expect(mocks.bag.storeState.customProxyGroups).toEqual([
      {
        id: "source-group:source-1",
        sourceId: "source-1",
        name: "📦 主力机场",
        emoji: "📦",
        memberSource: "filtered-nodes",
        includeInGroupMembers: true,
        groupType: "select",
        advanced: { sourceIds: ["source-1"] },
      },
    ]);

    renderToStaticMarkup(React.createElement(UnsavedPrompt));
    const triggerBeforeUnload = () => {
      const event = { preventDefault: vi.fn(), returnValue: "" } as any;
      listeners.get("beforeunload")?.(event);
      return event;
    };

    expect(useUIStore.getState().savedDraftSignature).toBe(getDraftSignature(mocks.bag.storeState));
    expect(triggerBeforeUnload().preventDefault).not.toHaveBeenCalled();

    const baseSources = mocks.bag.storeState.sources;
    mocks.bag.storeState = {
      ...mocks.bag.storeState,
      sources: baseSources.map((s: any) => (s.id === "source-1" ? { ...s, remark: "新备注" } : s)),
    };
    expect(triggerBeforeUnload().preventDefault).toHaveBeenCalled();

    mocks.bag.storeState = { ...mocks.bag.storeState, sources: baseSources };
    expect(triggerBeforeUnload().preventDefault).not.toHaveBeenCalled();

    mocks.bag.storeState = {
      ...mocks.bag.storeState,
      sources: baseSources.map((s: any) => {
        if (s.id !== "source-1") return s;
        const { standaloneGroup: _removed, ...rest } = s;
        return rest;
      }),
    };
    expect(triggerBeforeUnload().preventDefault).toHaveBeenCalled();

    mocks.bag.storeState = {
      ...mocks.bag.storeState,
      sources: baseSources.map((s: any) => (s.id === "source-2" ? { ...s, standaloneGroup: true } : s)),
    };
    expect(triggerBeforeUnload().preventDefault).toHaveBeenCalled();

    mocks.bag.storeState = { ...mocks.bag.storeState, sources: baseSources };
    expect(triggerBeforeUnload().preventDefault).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("normalizes keyless, duplicate, and partial legacy config fields cleanly", async () => {
    const stableTypeOptions = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-stable",
            token: "token-stable",
            urls: "not-an-array",
            nodes: "not-an-array",
            config: {
              sources: [
                null,
                { type: "url", content: " raw-url ", userinfoUrl: " raw-info ", lastParsedContent: " raw-last " },
                { type: "yaml", content: "proxies: []", lastParsedContent: "proxies: []" },
              ],
              deletedNodes: [
                null,
                { originName: "   " },
                { originName: "OnlyOrigin" },
              ],
              deletedNodeNames: ["OnlyOrigin"],
              hiddenProxyGroups: [123, "  ", "ai", "ai"],
              proxyGroupOrder: [123, "module:ai"],
              proxyGroupAdvanced: {
                " auto ": { includeRegex: "HK" },
                empty: {},
              },
              listenerPorts: {
                "  ": 1000,
              },
              groupListeners: [
                null,
                { target: null, port: 7890 },
                { target: { kind: "module", id: 123 }, port: 7890 },
                { target: { kind: "module", id: "auto" }, port: 7895 },
              ],
            },
          },
        })
      ),
    });
    useEditingSubscriptionLoader(stableTypeOptions);
    await flushAsync();
    expect(stableTypeOptions.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "1",
        type: "url",
        content: "raw-url",
        userinfoUrl: "raw-info",
        lastParsedContent: "raw-last",
      }),
      expect.objectContaining({
        id: "2",
        type: "yaml",
        content: "proxies: []",
        lastParsedContent: "proxies: []",
      }),
    ]);
    expect(mocks.bag.storeState.proxyGroupAdvanced).toEqual({ auto: { includeRegex: "HK" } });
    expect(mocks.bag.storeState.groupListeners).toEqual([
      { id: "group_listener_4", target: { kind: "module", id: "auto" }, port: 7895 },
    ]);

    vi.clearAllMocks();
    resetStoreState();
    const numericCandidateOptions = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-num",
            token: "token-num",
            nodes: [node("N10", { _sourceIds: ["10"] }), node("N2", { _sourceIds: ["2"] })],
            config: {
              sources: [
                { type: "url", content: "https://two.example/sub" },
                { type: "url", content: "https://ten.example/sub" },
              ],
            },
          },
        })
      ),
    });
    useEditingSubscriptionLoader(numericCandidateOptions);
    await flushAsync();
    expect(numericCandidateOptions.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({ id: "2" }),
      expect.objectContaining({ id: "10" }),
    ]);

    vi.clearAllMocks();
    resetStoreState();
    const alphaAndDupOptions = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-alpha",
            token: "token-alpha",
            nodes: [node("NB", { _sourceIds: ["src-b"] }), node("NA", { _sourceIds: ["src-a"] })],
            config: {
              sources: [
                { type: "url", content: "https://a.example/sub" },
                { type: "url", content: "https://b.example/sub" },
              ],
            },
          },
        })
      ),
    });
    useEditingSubscriptionLoader(alphaAndDupOptions);
    await flushAsync();
    expect(alphaAndDupOptions.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({ id: "src-a" }),
      expect.objectContaining({ id: "src-b" }),
    ]);

    vi.clearAllMocks();
    resetStoreState();
    const dupIdOptions = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-dup",
            token: "token-dup",
            subscriptionInfo: { upload: 512 },
            nodes: [node("ND", { _sourceIds: ["dup"] })],
            config: {
              sources: [
                { id: "dup", type: "url", content: "https://one.example/sub", subscriptionUserInfo: { upload: 256 } },
                { id: "dup", type: "yaml", content: "proxies: []" },
                { id: "dup", type: "nodes", content: "ss://node" },
              ],
            },
          },
        })
      ),
    });
    useEditingSubscriptionLoader(dupIdOptions);
    await flushAsync();
    expect(dupIdOptions.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({ id: "dup", subscriptionUserInfo: { upload: 256 } }),
      expect.objectContaining({ id: "dup-2" }),
      expect.objectContaining({ id: "dup-3" }),
    ]);

    vi.clearAllMocks();
    resetStoreState();
    const nonObjectCfgOptions = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-raw-cfg",
            token: "token-raw-cfg",
            urls: ["raw-fallback-url"],
            nodes: [node("RawNode")],
            config: null,
          },
        })
      ),
    });
    useEditingSubscriptionLoader(nonObjectCfgOptions);
    await flushAsync();
    expect(nonObjectCfgOptions.setStoreSources).toHaveBeenCalledWith([
      expect.objectContaining({ id: "1", content: "raw-fallback-url" }),
    ]);

    vi.clearAllMocks();
    const emptyErrorOptions = makeOptions({
      loadSubscription: vi.fn(async () => response(500, {})),
    });
    useEditingSubscriptionLoader(emptyErrorOptions);
    await flushAsync();
    expect(mocks.toast).toHaveBeenCalledWith({ title: "加载订阅失败", variant: "destructive" });
  });

  it("preserves sourceOrder inside proxyGroupAdvanced and customProxyGroups when loading a saved subscription", async () => {
    resetStoreState();
    const options = makeOptions({
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-source-order",
            token: "token-source-order",
            name: "Source Order Saved",
            urls: ["https://one.example/sub", "https://two.example/sub"],
            nodes: [
              node("One", { _sourceIds: ["s1"] }),
              node("Two", { _sourceIds: ["s2"] }),
            ],
            config: {
              sources: [
                { id: "s1", type: "url", content: "https://one.example/sub" },
                { id: "s2", type: "url", content: "https://two.example/sub" },
              ],
              proxyGroupAdvanced: {
                select: {
                  sourceIds: ["s1", "s2"],
                  sourceOrder: ["s2", "s1"],
                },
                ai: {
                  sourceOrder: [" s2 ", "s2", "s1", ""],
                },
              },
              customProxyGroups: [
                {
                  id: "custom-order",
                  name: "Custom Order",
                  emoji: "🧩",
                  groupType: "select",
                  advanced: {
                    sourceIds: ["s1", "s2"],
                    sourceOrder: ["s2", "s1"],
                  },
                },
              ],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    expect(mocks.bag.storeState.proxyGroupAdvanced).toEqual({
      select: {
        sourceIds: ["s1", "s2"],
        sourceOrder: ["s2", "s1"],
      },
      ai: {
        sourceOrder: ["s2", "s1"],
      },
    });
    expect(mocks.bag.storeState.customProxyGroups).toEqual([
      {
        id: "custom-order",
        name: "Custom Order",
        emoji: "🧩",
        groupType: "select",
        advanced: {
          sourceIds: ["s1", "s2"],
          sourceOrder: ["s2", "s1"],
        },
      },
    ]);
  });

  it("hydrates userAgent, regionGroups, and sourceRegion, syncs region sub-groups from effectiveNodes on load, and tracks dirty edits", async () => {
    useUIStore.setState({ savedDraftSignature: null, unappliedInputCount: 0 });
    resetStoreState();
    const options = makeOptions({
      setStoreSources: vi.fn((sources) => {
        mocks.bag.storeState = { ...mocks.bag.storeState, sources };
      }),
      loadSubscription: vi.fn(async () =>
        response(200, {
          subscription: {
            id: "sub-regions",
            token: "token-regions",
            name: "Regions Saved",
            urls: ["https://one.example/sub"],
            nodes: [
              node("🇺🇸 US-01", { _sourceIds: ["s1"] }),
              node("🇷🇺 RU-01", { _sourceIds: ["s1"] }),
              node("🇯🇵 JP-Filtered", { _sourceIds: ["s1"] }),
            ],
            config: {
              nodeNameFilter: {
                enabled: true,
                excludeRegexes: ["JP-Filtered"],
              },
              sources: [
                {
                  id: "s1",
                  type: "url",
                  content: "https://one.example/sub",
                  remark: "赔钱",
                  standaloneGroup: true,
                  regionGroups: true,
                  userAgent: "  clash-verge/v2.5.2  ",
                },
                {
                  id: "s2",
                  type: "yaml",
                  content: "proxies: []",
                  regionGroups: true,
                  userAgent: "ignored-non-url",
                },
              ],
              dialerProxyGroups: [
                {
                  id: "d1",
                  name: "🇺🇸 赔钱-美国",
                  type: "select",
                  relayNodes: ["DIRECT"],
                  targetNodes: [],
                },
              ],
              customProxyGroups: [
                {
                  id: "source-region-group:s1:us",
                  sourceId: "s1",
                  sourceRegion: "us",
                  name: "🇺🇸 赔钱-美国",
                  emoji: "🇺🇸",
                  groupType: "fallback",
                },
                {
                  id: "source-region-group:s1:jp",
                  sourceId: "s1",
                  sourceRegion: "jp",
                  name: "🇯🇵 赔钱-日本",
                  emoji: "🇯🇵",
                  groupType: "url-test",
                },
              ],
            },
          },
        })
      ),
    });

    useEditingSubscriptionLoader(options);
    await flushAsync();

    const restoredSources = options.setStoreSources.mock.calls[0][0];
    expect(restoredSources[0]).toMatchObject({
      id: "s1",
      remark: "赔钱",
      standaloneGroup: true,
      regionGroups: true,
      userAgent: "clash-verge/v2.5.2",
    });
    expect(restoredSources[1]).toMatchObject({
      id: "s2",
      regionGroups: true,
    });
    expect(restoredSources[1]).not.toHaveProperty("userAgent");

    expect(mocks.bag.storeState.customProxyGroups).toEqual([
      expect.objectContaining({
        id: "source-group:s1",
        sourceId: "s1",
        name: "📦 赔钱",
      }),
      expect.objectContaining({
        id: "source-region-group:s1:us",
        sourceId: "s1",
        sourceRegion: "us",
        name: "🇺🇸 赔钱-美国 (2)",
        groupType: "fallback",
      }),
      expect.objectContaining({
        id: "source-region-group:s1:ru",
        sourceId: "s1",
        sourceRegion: "ru",
        name: "🇷🇺 赔钱-俄罗斯",
        groupType: "url-test",
      }),
    ]);

    const savedSig = useUIStore.getState().savedDraftSignature;
    expect(savedSig).toBe(getDraftSignature(mocks.bag.storeState));

    const withChangedUa = {
      ...mocks.bag.storeState,
      sources: mocks.bag.storeState.sources.map((s: any) =>
        s.id === "s1" ? { ...s, userAgent: "mihomo/1.19.24" } : s
      ),
    };
    expect(getDraftSignature(withChangedUa)).not.toBe(savedSig);

    const withChangedRegionGroups = {
      ...mocks.bag.storeState,
      sources: mocks.bag.storeState.sources.map((s: any) =>
        s.id === "s1" ? { ...s, regionGroups: false } : s
      ),
    };
    expect(getDraftSignature(withChangedRegionGroups)).not.toBe(savedSig);

    const withChangedSourceRegion = {
      ...mocks.bag.storeState,
      customProxyGroups: mocks.bag.storeState.customProxyGroups.map((g: any, index: number) =>
        index === 1 ? { ...g, sourceRegion: "hk" } : g
      ),
    };
    expect(getDraftSignature(withChangedSourceRegion)).not.toBe(savedSig);
  });
});

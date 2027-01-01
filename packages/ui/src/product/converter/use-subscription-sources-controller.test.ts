import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_NODE_NAME_TEMPLATE } from "@subboost/core/node-name-template";
import type { ParsedNode } from "@subboost/core/types/node";
import type { SubscriptionSource } from "@subboost/ui/store/config-store";

const mocks = vi.hoisted(() => {
  const hookState = {
    states: [] as unknown[],
    stateIndex: 0,
    effectDeps: [] as Array<readonly unknown[] | undefined>,
    effectIndex: 0,
    pendingEffects: [] as Array<() => void>,
  };

  const store: {
    nodes: ParsedNode[];
    parseErrors: string[];
    sources: SubscriptionSource[];
    setSources: ReturnType<typeof vi.fn>;
    parseSingleSource: ReturnType<typeof vi.fn>;
  } = {
    nodes: [],
    parseErrors: [],
    sources: [],
    setSources: vi.fn(),
    parseSingleSource: vi.fn(),
  };

  const userStore: { user: any } = { user: null };
  const interactions = {
    sourceAdded: vi.fn(),
    sourceImported: vi.fn(),
  };

  const useConfigStore = vi.fn(() => store) as any;
  useConfigStore.getState = vi.fn(() => store);

  return {
    hookState,
    store,
    userStore,
    interactions,
    toast: vi.fn(),
    useConfigStore,
  };
});

function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
  if (!prev || !next || prev.length !== next.length) return true;
  return next.some((item, index) => !Object.is(item, prev[index]));
}

vi.mock("react", () => ({
  useCallback: <T extends (...args: any[]) => any>(fn: T) => fn,
  useMemo: <T,>(factory: () => T) => factory(),
  useState: <T,>(initial: T | (() => T)) => {
    const index = mocks.hookState.stateIndex++;
    if (mocks.hookState.states.length <= index) {
      mocks.hookState.states.push(typeof initial === "function" ? (initial as () => T)() : initial);
    }
    const setter = (next: T | ((prev: T) => T)) => {
      mocks.hookState.states[index] =
        typeof next === "function" ? (next as (prev: T) => T)(mocks.hookState.states[index] as T) : next;
    };
    return [mocks.hookState.states[index] as T, setter] as const;
  },
  useEffect: (effect: () => void, deps?: readonly unknown[]) => {
    const index = mocks.hookState.effectIndex++;
    const prevDeps = mocks.hookState.effectDeps[index];
    if (depsChanged(prevDeps, deps)) {
      mocks.hookState.effectDeps[index] = deps;
      mocks.hookState.pendingEffects.push(effect);
    }
  },
}));

vi.mock("@subboost/ui/components/ui/toaster", () => ({ toast: mocks.toast }));
vi.mock("@subboost/ui/store/config-store", () => ({
  getNodeSourceIds: (node: any) => (Array.isArray(node?._sourceIds) ? node._sourceIds : []),
  useConfigStore: mocks.useConfigStore,
}));
vi.mock("@subboost/ui/store/user-store", () => ({ useUserStore: () => mocks.userStore }));
vi.mock("@subboost/ui/product/interactions", () => ({ useProductInteractionAdapter: () => mocks.interactions }));

import {
  useSubscriptionSourcesController,
  type SourceEditorPage,
  type SubscriptionSourcesMode,
} from "./use-subscription-sources-controller";

function resetHookState() {
  mocks.hookState.states = [];
  mocks.hookState.stateIndex = 0;
  mocks.hookState.effectDeps = [];
  mocks.hookState.effectIndex = 0;
  mocks.hookState.pendingEffects = [];
}

function useRenderedController(mode: SubscriptionSourcesMode = "quick") {
  mocks.hookState.stateIndex = 0;
  mocks.hookState.effectIndex = 0;
  mocks.hookState.pendingEffects = [];
  useSubscriptionSourcesController({ mode });
  for (const effect of mocks.hookState.pendingEffects.splice(0)) effect();
  mocks.hookState.stateIndex = 0;
  mocks.hookState.effectIndex = 0;
  mocks.hookState.pendingEffects = [];
  return useSubscriptionSourcesController({ mode });
}

const urlSource: SubscriptionSource = {
  id: "s1",
  type: "url",
  content: "https://example.com/sub",
  tag: "HK",
  nameTemplate: DEFAULT_NODE_NAME_TEMPLATE,
  useProxyProviders: false,
  userinfoUrl: "https://example.com/info",
  userinfoUserAgent: "clash",
  parsed: true,
  nodeCount: 2,
};

const yamlSource: SubscriptionSource = {
  id: "y1",
  type: "yaml",
  content: "proxies:\n  - {name: ts, type: tailscale}\n",
  parsed: true,
  parsing: false,
  nodeCount: 1,
};

describe("useSubscriptionSourcesController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetHookState();
    mocks.store.nodes = [];
    mocks.store.parseErrors = [];
    mocks.store.sources = [urlSource];
    mocks.store.setSources.mockImplementation((next: SubscriptionSource[]) => {
      mocks.store.sources = next;
    });
    mocks.store.parseSingleSource.mockResolvedValue(undefined);
    mocks.userStore.user = { isAdmin: false, quota: { maxImportSourcesPerType: 2 } };
  });

  it("creates a yaml source with addDiySource, closes the menu, and opens the editor on the diy page", () => {
    vi.spyOn(Date, "now").mockReturnValue(1700000000500);
    let controller = useRenderedController("quick");
    controller.setShowAddMenu(true);
    controller = useRenderedController("quick");
    expect(controller.showAddMenu).toBe(true);

    controller.addDiySource();
    controller = useRenderedController("quick");

    expect(mocks.store.sources).toEqual([
      urlSource,
      {
        id: "1700000000500",
        type: "yaml",
        content: "",
        nameTemplate: DEFAULT_NODE_NAME_TEMPLATE,
      },
    ]);
    expect(mocks.interactions.sourceAdded).toHaveBeenCalledWith({
      mode: "quick",
      sourceType: "yaml",
      sourceCount: 2,
    });
    expect(controller.showAddMenu).toBe(false);
    expect(controller.expandedSource?.id).toBe("1700000000500");
    expect(controller.expandedSourceInitialPage).toBe("diy");
  });

  it("avoids duplicate source ids when Date.now collides with an existing source", () => {
    vi.spyOn(Date, "now").mockReturnValue(1700000000500);
    mocks.store.sources = [{ ...urlSource, id: "1700000000500" }];
    let controller = useRenderedController("advanced");

    controller.addDiySource();
    controller = useRenderedController("advanced");

    expect(mocks.store.sources[1]?.id).toBe("1700000000501");
    expect(controller.expandedSource?.id).toBe("1700000000501");
    expect(controller.expandedSourceInitialPage).toBe("diy");
  });

  it("enforces the yaml source quota for addDiySource without opening the editor", () => {
    mocks.userStore.user = { isAdmin: false, quota: { maxImportSourcesPerType: 1 } };
    mocks.store.sources = [urlSource, yamlSource];
    let controller = useRenderedController("quick");
    controller.setShowAddMenu(true);
    controller = useRenderedController("quick");

    controller.addDiySource();
    controller = useRenderedController("quick");

    expect(mocks.toast).toHaveBeenCalledWith({ title: "每种导入方式最多 1 个", variant: "warning" });
    expect(mocks.store.setSources).not.toHaveBeenCalled();
    expect(mocks.interactions.sourceAdded).not.toHaveBeenCalled();
    expect(controller.showAddMenu).toBe(false);
    expect(controller.expandedSource).toBeNull();
    expect(controller.expandedSourceInitialPage).toBe("yaml");

    mocks.toast.mockClear();
    mocks.userStore.user = null;
    mocks.store.sources = [yamlSource, { ...yamlSource, id: "y2" }];
    controller = useRenderedController("quick");
    controller.addDiySource();
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "未登录用户每种导入方式最多 2 个（登录后可提升）",
      variant: "warning",
    });
  });

  it("opens the expanded editor on a default or specified page and resets page on close and apply", () => {
    mocks.store.sources = [urlSource, yamlSource];
    let controller = useRenderedController("quick");
    expect(controller.expandedSourceInitialPage).toBe("yaml");

    controller.openExpandedSourceEditor("y1", "tailscale");
    controller = useRenderedController("quick");
    expect(controller.expandedSource?.id).toBe("y1");
    expect(controller.expandedSourceInitialPage).toBe("tailscale");

    controller.openExpandedSourceEditor("y1");
    controller = useRenderedController("quick");
    expect(controller.expandedSourceInitialPage).toBe("yaml");

    controller.openExpandedSourceEditor("y1", "diy");
    controller = useRenderedController("quick");
    expect(controller.expandedSourceInitialPage).toBe("diy");

    controller.closeExpandedSourceEditor();
    controller = useRenderedController("quick");
    expect(controller.expandedSource).toBeNull();
    expect(controller.expandedSourceInitialPage).toBe("yaml");

    controller.openExpandedSourceEditor("y1", "diy");
    controller = useRenderedController("quick");
    controller.applyExpandedSourceContent("proxies:\n  - {name: diy-node, type: wireguard}\n");
    controller = useRenderedController("quick");
    expect(controller.expandedSource).toBeNull();
    expect(controller.expandedSourceInitialPage).toBe("yaml");
    expect(mocks.store.parseSingleSource).toHaveBeenCalledWith("y1");

    mocks.store.parseSingleSource.mockClear();
    controller.openExpandedSourceEditor("y1", "diy");
    controller = useRenderedController("quick");
    controller.applyExpandedSourceContent(mocks.store.sources[1].content);
    controller = useRenderedController("quick");
    expect(controller.expandedSource).toBeNull();
    expect(controller.expandedSourceInitialPage).toBe("yaml");
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();

    mocks.store.sources = [urlSource, { ...yamlSource, parsing: true }];
    controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("y1", "diy");
    controller = useRenderedController("quick");
    controller.applyExpandedSourceContent("proxies:\n  - {name: while-parsing, type: wireguard}\n");
    controller = useRenderedController("quick");
    expect(controller.expandedSource).toBeNull();
    expect(controller.expandedSourceInitialPage).toBe("yaml");
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();
  });

  it.each<SourceEditorPage>(["yaml", "tailscale", "diy"])("resets expandedSourceInitialPage after opening on %s", (page) => {
    mocks.store.sources = [urlSource, yamlSource];
    let controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("y1", page);
    controller = useRenderedController("quick");
    expect(controller.expandedSourceInitialPage).toBe(page);

    controller.closeExpandedSourceEditor();
    controller = useRenderedController("quick");
    expect(controller.expandedSource).toBeNull();
    expect(controller.expandedSourceInitialPage).toBe("yaml");
  });

  it.each<Partial<SubscriptionSource>>([
    { tag: "JP" },
    { nameTemplate: "{name}" },
    { useProxyProviders: true },
    { userAgent: "FlClash/v0.8.86 clash-verge" },
    { userinfoUrl: "https://example.com/next" },
    { userinfoUserAgent: "mihomo" },
  ])("re-imports on close when metadata changes (%o)", (patch) => {
    mocks.store.sources = [urlSource];
    let controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("s1");
    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", patch);
    controller = useRenderedController("quick");
    controller.closeExpandedSourceEditor();
    expect(mocks.store.parseSingleSource).toHaveBeenCalledWith("s1");
  });

  it("updates remark, standaloneGroup, and regionGroups without marking parsed sources pending or re-importing on dialog close", () => {
    mocks.store.sources = [{ ...urlSource, parsed: true }];
    let controller = useRenderedController("quick");

    controller.updateSourceMeta("s1", { remark: "主力机场" });
    expect(mocks.store.sources[0]).toEqual(
      expect.objectContaining({ id: "s1", remark: "主力机场", parsed: true })
    );

    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { standaloneGroup: true });
    expect(mocks.store.sources[0]).toEqual(
      expect.objectContaining({ id: "s1", remark: "主力机场", standaloneGroup: true, parsed: true })
    );

    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { regionGroups: true });
    expect(mocks.store.sources[0]).toEqual(
      expect.objectContaining({ id: "s1", remark: "主力机场", standaloneGroup: true, regionGroups: true, parsed: true })
    );

    controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("s1");
    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { remark: "自建家宽" });
    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { standaloneGroup: undefined });
    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { regionGroups: undefined });
    controller = useRenderedController("quick");
    controller.closeExpandedSourceEditor();

    expect(mocks.store.sources[0]).toEqual(
      expect.objectContaining({
        id: "s1",
        remark: "自建家宽",
        standaloneGroup: undefined,
        regionGroups: undefined,
        parsed: true,
      })
    );
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();
  });

  it("marks url sources pending import only when trimmed userAgent changes and skips re-import on close for blank or proxy-provider sources", () => {
    mocks.store.sources = [{ ...urlSource, userAgent: "mihomo/1.19.24", parsed: true }, { ...yamlSource, parsed: true }];
    let controller = useRenderedController("quick");

    controller.updateSourceMeta("s1", { userAgent: "  mihomo/1.19.24  " });
    expect(mocks.store.sources[0]?.parsed).toBe(true);

    controller = useRenderedController("quick");
    controller.updateSourceMeta("y1", { userAgent: "v2rayN/7.20.4" });
    expect(mocks.store.sources[1]?.parsed).toBe(true);

    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { userAgent: "v2rayN/7.20.4" });
    expect(mocks.store.sources[0]).toEqual(expect.objectContaining({ userAgent: "v2rayN/7.20.4", parsed: false }));

    mocks.store.sources = [{ ...urlSource, content: "   ", userAgent: undefined, parsed: false }];
    controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("s1");
    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { userAgent: "mihomo/1.19.24" });
    controller = useRenderedController("quick");
    controller.closeExpandedSourceEditor();
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();

    mocks.store.sources = [{ ...urlSource, useProxyProviders: true, userAgent: "mihomo/1.19.24", parsed: true }];
    controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("s1");
    controller = useRenderedController("quick");
    controller.updateSourceMeta("s1", { userAgent: undefined });
    controller = useRenderedController("quick");
    controller.closeExpandedSourceEditor();
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();
  });

  it("re-imports on close only when content changed since opening", () => {
    mocks.store.sources = [urlSource];
    let controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("s1");
    controller = useRenderedController("quick");
    expect(controller.expandedSourcePreviewName).toBe("[HK]节点名称");

    controller.closeExpandedSourceEditor();
    controller = useRenderedController("quick");
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();

    mocks.store.sources = [{ ...urlSource, tag: undefined, nameTemplate: undefined, userinfoUrl: undefined, userinfoUserAgent: undefined }];
    controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("s1");
    controller = useRenderedController("quick");
    controller.updateSource("s1", "https://example.com/updated");
    controller = useRenderedController("quick");
    controller.closeExpandedSourceEditor();
    expect(mocks.store.parseSingleSource).toHaveBeenCalledWith("s1");
  });

  it("initializes advanced mode when empty and exposes derived errors, nodes, and quota limits", () => {
    mocks.store.sources = [];
    let controller = useRenderedController("advanced");
    expect(mocks.store.sources).toEqual([
      { id: "1", type: "url", content: "", nameTemplate: DEFAULT_NODE_NAME_TEMPLATE },
    ]);

    mocks.userStore.user = { isAdmin: true };
    controller = useRenderedController("quick");
    expect(controller.maxSourcesPerType).toBe(Number.POSITIVE_INFINITY);

    mocks.userStore.user = { isAdmin: false, quota: { maxImportSourcesPerType: -1 } };
    controller = useRenderedController("quick");
    expect(controller.maxSourcesPerType).toBe(5);

    mocks.store.sources = [urlSource, yamlSource];
    mocks.store.parseErrors = ["parse failed"];
    mocks.store.nodes = [
      { name: "a", type: "ss", _sourceIds: ["s1"] } as unknown as ParsedNode,
      { name: "b", type: "tailscale", "state-dir": "tailscale/other", _sourceIds: ["s1"] } as unknown as ParsedNode,
      { name: "c", type: "tailscale", "state-dir": "tailscale/self", _sourceIds: ["y1"] } as unknown as ParsedNode,
    ];
    controller = useRenderedController("quick");
    controller.openExpandedSourceEditor("y1");
    controller = useRenderedController("quick");

    expect(controller.nodeCount).toBe(3);
    expect(controller.error).toBe("parse failed");
    expect(controller.nodesBySourceId.get("s1")).toHaveLength(2);
    expect(controller.expandedSourceTailscaleStateDirs).toEqual(["tailscale/other"]);
  });

  it("supports adding, updating, reordering, type switching, removing, and importing sources", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1700000000900);
    let controller = useRenderedController("quick");
    controller.addSource();
    controller = useRenderedController("quick");
    expect(mocks.store.sources).toHaveLength(2);
    expect(mocks.store.sources[1]).toEqual(expect.objectContaining({ id: "1700000000900", type: "url" }));

    controller.updateSource("s1", urlSource.content);
    controller.updateSourceMeta("s1", { tag: "HK" });
    controller.updateSourceMeta("s1", { nodeCount: 9 });
    expect(mocks.store.sources[0]?.nodeCount).toBe(9);

    controller.moveSource("s1", "up");
    controller.moveSource("s1", "down");
    expect(mocks.store.sources[0]?.id).toBe("1700000000900");

    controller.updateSourceType("missing", "yaml");
    controller.updateSourceType("s1", "url");
    controller.updateSourceType("s1", "yaml");
    expect(mocks.store.sources.find((item) => item.id === "s1")?.type).toBe("yaml");

    mocks.userStore.user = { isAdmin: false, quota: { maxImportSourcesPerType: 1 } };
    controller = useRenderedController("quick");
    controller.updateSourceType("1700000000900", "yaml");
    expect(mocks.toast).toHaveBeenCalledWith({ title: "每种导入方式最多 1 个", variant: "warning" });

    mocks.toast.mockClear();
    mocks.userStore.user = null;
    mocks.store.sources = [yamlSource, { ...yamlSource, id: "y2" }, urlSource];
    controller = useRenderedController("quick");
    controller.updateSourceType("s1", "yaml");
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "未登录用户每种导入方式最多 2 个（登录后可提升）",
      variant: "warning",
    });

    mocks.userStore.user = { isAdmin: true };
    controller = useRenderedController("quick");
    controller.updateSourceType("y1", "url");
    expect(mocks.store.sources.find((item) => item.id === "y1")).toEqual(
      expect.objectContaining({ type: "url", useProxyProviders: false })
    );

    controller.removeSource("y2");
    expect(mocks.store.sources.some((item) => item.id === "y2")).toBe(false);
    mocks.store.sources = [urlSource];
    controller = useRenderedController("quick");
    controller.removeSource("s1");
    expect(mocks.store.sources).toHaveLength(1);

    await controller.handleImportSource("missing");
    expect(mocks.store.parseSingleSource).not.toHaveBeenCalled();

    mocks.store.sources = [{ ...urlSource, parsed: true, nodeCount: 3 }];
    controller = useRenderedController("quick");
    await controller.handleImportSource("s1");
    expect(mocks.interactions.sourceImported).toHaveBeenCalledWith({
      mode: "quick",
      sourceType: "url",
      result: "success",
      sourceCount: 1,
      nodeCount: 3,
      usesProxyProvider: false,
    });

    mocks.interactions.sourceImported.mockClear();
    mocks.store.sources = [{ ...urlSource, parsed: false, error: "boom", nodeCount: undefined }];
    mocks.store.parseSingleSource.mockImplementationOnce(async () => {
      mocks.store.sources = [];
    });
    controller = useRenderedController("quick");
    await controller.handleImportSource("s1");
    expect(mocks.interactions.sourceImported).toHaveBeenCalledWith(
      expect.objectContaining({ result: "runtimeError", nodeCount: 0 })
    );

    mocks.interactions.sourceImported.mockClear();
    mocks.store.sources = [{ ...urlSource, parsed: false, error: undefined, errorInfo: undefined, nodeCount: 0 }];
    controller = useRenderedController("quick");
    await controller.handleImportSource("s1");
    expect(mocks.interactions.sourceImported).toHaveBeenCalledWith(
      expect.objectContaining({ result: "validationError", nodeCount: 0 })
    );
  });
});

import { describe, expect, it } from "vitest";
import { NodeNameFilterConfigError } from "@subboost/core/subscription/node-name-filter";
import {
  areSubscriptionUrlListsEquivalent,
  countNodeProtocols,
  normalizeSubscriptionConfigForPersistence,
  normalizeSubscriptionInfoForPersistence,
  normalizeSubscriptionName,
  normalizeSubscriptionNodeList,
  normalizeSubscriptionUrlList,
  serializeSubscriptionDetailData,
  serializeSubscriptionSummaryData,
  validateSubscriptionNodeList,
} from "./crud";

describe("subscription CRUD shared helpers", () => {
  it("normalizes create/update payload fields", () => {
    expect(normalizeSubscriptionName("  Demo  ")).toBe("Demo");
    expect(normalizeSubscriptionName(123)).toBe("");
    expect(normalizeSubscriptionUrlList([" https://example.com/sub ", 123, ""])).toEqual(["https://example.com/sub"]);
    expect(normalizeSubscriptionUrlList(null)).toEqual([]);
    expect(
      normalizeSubscriptionNodeList([
        { name: "Node", type: "ss", server: "node.example.com", port: 443, "dialer-proxy": "proxy" },
      ] as any)
    ).toEqual([{ name: "Node", type: "ss", server: "node.example.com", port: 443 }]);
    expect(normalizeSubscriptionNodeList("not-an-array")).toEqual([]);
    expect(normalizeSubscriptionInfoForPersistence({ upload: 1, download: 2, total: 3, ignored: "x" })).toEqual({
      upload: 1,
      download: 2,
      total: 3,
    });
    expect(areSubscriptionUrlListsEquivalent(["b", "a"], ["a", "b"])).toBe(true);
    expect(areSubscriptionUrlListsEquivalent(["a"], ["a", "b"])).toBe(false);
    expect(areSubscriptionUrlListsEquivalent(["a", "b"], ["a", "c"])).toBe(false);
  });

  it("strictly validates persisted node lists without blocking unknown forward-compatible types", () => {
    expect(
      validateSubscriptionNodeList([
        { name: "Future", type: "future-protocol", server: "future.example.com", port: 443, password: null, "dialer-proxy": "x" },
        { name: "Direct", type: "direct" },
        { name: "DNS", type: "dns" },
        { name: "Relay", type: "relay", proxies: ["Future"] },
        { name: "TS", type: "Tailscale", "auth-key": "tskey-1" },
      ])
    ).toEqual([
      { name: "Future", type: "future-protocol", server: "future.example.com", port: 443, password: null },
      { name: "Direct", type: "direct" },
      { name: "DNS", type: "dns" },
      { name: "Relay", type: "relay", proxies: ["Future"] },
      { name: "TS", type: "tailscale", "auth-key": "tskey-1" },
    ]);

    for (const [value, message] of [
      ["bad", "节点列表必须是数组"],
      [[null], "节点 #1 必须是对象"],
      [[{ name: 123, type: "ss", server: "x", port: 1 }], "节点 #1 缺少有效名称"],
      [[{ name: "A", type: 123, server: "x", port: 1 }], "节点 #1 缺少有效类型"],
      [[{ name: "A", type: "ss", server: "", port: 1 }], "节点 #1 缺少有效服务器地址"],
      [[{ name: "A", type: "ss", server: "x", port: 0 }], "节点 #1 的端口"],
      [[{ name: "A", type: "relay", proxies: [""] }], "relay proxies"],
      [[{ name: "A", type: "tailscale", "control-url": "ftp://bad" }], "Tailscale control-url"],
      [[{ name: "A", type: "ss", server: "x", port: 443, password: { nested: true } }], "password 必须是字符串或可无损表示的整数"],
    ] as const) {
      expect(() => validateSubscriptionNodeList(value)).toThrow(message);
    }
  });

  it("normalizes config, sources, and smart node matching state", () => {
    expect(
      normalizeSubscriptionConfigForPersistence(
        {
          config: {
            theme: "dark",
            sources: [{ type: "url", content: " https://example.com/a\nhttps://example.com/b " }],
          },
          smartNodeMatchingEnabled: false,
        },
        {
          existingConfig: { keep: true },
          idFactory: () => "source-id",
          splitUrlLines: true,
          defaultSmartNodeMatchingEnabled: true,
        }
      )
    ).toEqual({
      keep: true,
      theme: "dark",
      sources: [
        { id: "source-id", type: "url", content: "https://example.com/a" },
        { id: "source-id-2", type: "url", content: "https://example.com/b" },
      ],
      smartNodeMatchingEnabled: false,
    });

    expect(
      normalizeSubscriptionConfigForPersistence(
        { config: { theme: "light" } },
        { existingConfig: { old: true }, mergeExistingConfig: false }
      )
    ).toEqual({ theme: "light" });

    expect(
      normalizeSubscriptionConfigForPersistence(
        { config: undefined, smartNodeMatchingEnabled: undefined },
        { existingConfig: { old: true }, defaultSmartNodeMatchingEnabled: true }
      )
    ).toEqual({ old: true, smartNodeMatchingEnabled: true });

    expect(
      normalizeSubscriptionConfigForPersistence({ config: { sources: [] } })
    ).toEqual({});
  });

  it("strictly normalizes a persisted node name filter after config merge", () => {
    expect(
      normalizeSubscriptionConfigForPersistence(
        { config: { theme: "light" } },
        {
          existingConfig: {
            keep: true,
            nodeNameFilter: {
              enabled: true,
              excludeRegexes: ["  expired  ", "", "expired", "Traffic"],
            },
          },
        }
      )
    ).toEqual({
      keep: true,
      theme: "light",
      nodeNameFilter: {
        enabled: true,
        excludeRegexes: ["expired", "Traffic"],
      },
    });
  });

  it("keeps node name filter absent for legacy configs", () => {
    const merged = normalizeSubscriptionConfigForPersistence(
      { config: { theme: "light" } },
      { existingConfig: { keep: true } }
    );
    expect(merged).toEqual({ keep: true, theme: "light" });
    expect(merged).not.toHaveProperty("nodeNameFilter");

    const replaced = normalizeSubscriptionConfigForPersistence(
      { config: { theme: "light" } },
      {
        existingConfig: {
          nodeNameFilter: {
            enabled: true,
            excludeRegexes: ["expired"],
          },
        },
        mergeExistingConfig: false,
      }
    );
    expect(replaced).toEqual({ theme: "light" });
    expect(replaced).not.toHaveProperty("nodeNameFilter");
  });

  it("rejects invalid node name filter syntax with structured line errors", () => {
    try {
      normalizeSubscriptionConfigForPersistence({
        config: {
          nodeNameFilter: {
            enabled: true,
            excludeRegexes: ["valid", "["],
          },
        },
      });
      throw new Error("Expected invalid node name filter syntax to be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(NodeNameFilterConfigError);
      expect((error as NodeNameFilterConfigError).errors).toEqual([
        {
          code: "invalid_regex",
          line: 2,
          message: "正则语法无效",
        },
      ]);
    }
  });

  it("rejects unsafe node name filter regexes with structured line errors", () => {
    try {
      normalizeSubscriptionConfigForPersistence({
        config: {
          nodeNameFilter: {
            enabled: true,
            excludeRegexes: ["safe", "(a+)+$"],
          },
        },
      });
      throw new Error("Expected unsafe node name filter regex to be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(NodeNameFilterConfigError);
      expect((error as NodeNameFilterConfigError).errors).toEqual([
        {
          code: "unsafe_regex",
          line: 2,
          message: "正则可能导致运行时间过长",
        },
      ]);
    }
  });

  it("counts normalized node protocols sorted by count descending then name ascending", () => {
    const counts = countNodeProtocols([
      { type: "VMess" },
      { type: "  vmess  " },
      { type: "trojan" },
      { type: "ss" },
      { type: "SS" },
      { type: "vless" },
      { type: "   " },
      { type: "" },
      { type: 123 },
      {},
      null as any,
    ]);

    expect(counts).toEqual({
      ss: 2,
      vmess: 2,
      trojan: 1,
      vless: 1,
    });
    expect(Object.keys(counts)).toEqual(["ss", "vmess", "trojan", "vless"]);
  });

  it("serializes summary and detail response data", () => {
    const subscription = {
      id: "sub-1",
      name: "Saved",
      token: "token-1",
      isPrimary: true,
      autoUpdateInterval: 3600,
      cacheExpiresAt: new Date("2026-06-01T01:00:00.000Z"),
      lastAccessedAt: null,
      lastUpdatedAt: new Date("2026-06-01T02:00:00.000Z"),
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      updatedAt: new Date("2026-06-01T03:00:00.000Z"),
      autoUpdateState: {
        externalFailureCount: 2,
        lastFailedAt: new Date("2026-06-01T04:00:00.000Z"),
        nodeQuotaFailureCount: 2,
        lastNodeQuotaExceededAt: new Date("2026-06-01T05:00:00.000Z"),
        lastNodeQuotaActual: 120,
        lastNodeQuotaLimit: 100,
      },
    };
    const secrets = {
      urls: ["https://example.com/sub"],
      nodes: [
        { name: "Node 1", type: "VLESS" },
        { name: "Node 2", type: "ss" },
        { name: "Node 3", type: "vless" },
      ],
      config: { sources: [{ id: "source-1" }], smartNodeMatchingEnabled: false },
      subscriptionInfo: { total: 4096 },
    };

    expect(
      serializeSubscriptionSummaryData(subscription, secrets, {
        subscriptionUrl: "https://subboost.example/s/token-1",
        yamlUrl: "https://subboost.example/s/token-1.yaml",
        dateMode: "iso",
        includeCounts: true,
      })
    ).toMatchObject({
      id: "sub-1",
      nodeCount: 3,
      sourceCount: 1,
      protocolCounts: { vless: 2, ss: 1 },
      smartNodeMatchingEnabled: false,
      cacheExpiresAt: "2026-06-01T01:00:00.000Z",
      lastAccessedAt: null,
      autoUpdateState: {
        externalFailureCount: 2,
        lastFailedAt: "2026-06-01T04:00:00.000Z",
        nodeQuotaFailureCount: 2,
        lastNodeQuotaExceededAt: "2026-06-01T05:00:00.000Z",
        lastNodeQuotaActual: 120,
        lastNodeQuotaLimit: 100,
        disabledAt: null,
      },
      yamlUrl: "https://subboost.example/s/token-1.yaml",
    });

    expect(
      serializeSubscriptionDetailData(subscription, secrets, {
        subscriptionUrl: "https://subboost.example/s/token-1",
        dateMode: "preserve",
        includeLastAttemptedAt: false,
      })
    ).toMatchObject({
      urls: ["https://example.com/sub"],
      nodes: secrets.nodes,
      config: secrets.config,
      subscriptionInfo: { total: 4096 },
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
    });
    const detailWithoutCounts = serializeSubscriptionDetailData(subscription, secrets, {
      subscriptionUrl: "https://subboost.example/s/token-1",
      includeFailureSourceState: false,
      includeLastAttemptedAt: false,
    });
    expect(detailWithoutCounts.autoUpdateState).not.toHaveProperty("failureSourceState");
    expect(detailWithoutCounts.autoUpdateState).not.toHaveProperty("lastAttemptedAt");
    expect(detailWithoutCounts).not.toHaveProperty("protocolCounts");

    const minimalSummary = serializeSubscriptionSummaryData(
      {
        id: "sub-min",
        name: "Minimal",
        token: "token-min",
        isPrimary: false,
      },
      { config: {}, nodes: [] },
      { subscriptionUrl: "https://subboost.example/s/token-min" }
    );
    expect(minimalSummary).toMatchObject({
      id: "sub-min",
      autoUpdateInterval: null,
    });
    expect(minimalSummary).not.toHaveProperty("cacheExpiresAt");
    expect(minimalSummary).not.toHaveProperty("createdAt");
    expect(minimalSummary).not.toHaveProperty("updatedAt");
  });
});

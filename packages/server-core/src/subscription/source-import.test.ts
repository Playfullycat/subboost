import { describe, expect, it, vi } from "vitest";
import {
  buildSourceImportParseResult,
  importSubscriptionFromUrl,
  type SourceImportTransportRequest,
  type SourceImportTransportResult,
} from "./source-import";
import { SUBSCRIPTION_IMPORT_USER_AGENTS, SUBSCRIPTION_USER_AGENT_PRESETS } from "./user-agents";

const mihomoYaml = `
proxies:
  - name: node-a
    type: trojan
    server: example.com
    port: 443
    password: secret
`;

function ssLink(name = "SS Node"): string {
  const credential = Buffer.from("aes-128-gcm:secret").toString("base64url");
  return `ss://${credential}@ss.example.com:8388#${encodeURIComponent(name)}`;
}

describe("importSubscriptionFromUrl", () => {
  it("keeps an oversized YAML error bounded through the source import response", async () => {
    const content = `proxies: [*${"g".repeat(1_000_000)}]`;
    const result = await importSubscriptionFromUrl(
      { url: "https://local.subboost.test/sub" },
      { userAgents: ["probe"], fetchText: async () => ({ ok: true, content }) },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    for (const message of [result.error, result.errorInfo.message, result.errorInfo.detail]) {
      expect(message).toContain("unidentified alias");
      expect(message?.length).toBeLessThanOrEqual(512);
    }
    expect(JSON.stringify(result).length).toBeLessThan(2_000);
  });

  it("exposes client-only default user agents with clash-verge first and client presets", () => {
    expect(SUBSCRIPTION_IMPORT_USER_AGENTS).toEqual([
      "clash-verge/v2.5.2",
      "mihomo/1.19.24",
      "v2rayN/7.20.4",
    ]);
    expect(SUBSCRIPTION_IMPORT_USER_AGENTS.some((ua) => /Mozilla|Chrome/i.test(ua))).toBe(false);
    expect(SUBSCRIPTION_USER_AGENT_PRESETS).toEqual([
      { label: "Clash Verge (默认)", value: "clash-verge/v2.5.2" },
      { label: "Mihomo", value: "mihomo/1.19.24" },
      { label: "Clash Meta for Android", value: "ClashMetaForAndroid/2.11.5.Meta" },
      { label: "FlClash", value: "FlClash/v0.8.86 clash-verge" },
      { label: "v2rayN", value: "v2rayN/7.20.4" },
    ]);
  });

  it("stops after 1 content request with clash-verge/v2.5.2 when usable and keeps supplemental userinfo headers", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.purpose === "userinfo") {
        return {
          ok: true,
          content: "",
          headers: { "subscription-userinfo": "upload=1; download=2; total=3" },
        };
      }
      return { ok: true, content: mihomoYaml, headers: { "content-type": "text/yaml" } };
    });

    const result = await importSubscriptionFromUrl(
      {
        url: "https://example.com/sub.yaml",
        userinfoUrl: "https://example.com/userinfo",
        userinfoUserAgent: "mihomo/1.19.24",
      },
      { fetchText }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsedNodes).toHaveLength(1);
    expect(result.headers["content-type"]).toBe("text/yaml");
    expect(result.headers["subscription-userinfo"]).toContain("total=3");
    expect(buildSourceImportParseResult(result)).toEqual({
      nodes: result.parsedNodes,
      errors: result.parseErrors,
      totalParsed: 1,
      totalFailed: 0,
    });
    const contentCalls = fetchText.mock.calls.filter(([req]) => req.purpose === "content");
    expect(contentCalls).toHaveLength(1);
    expect(contentCalls[0]?.[0].userAgent).toBe("clash-verge/v2.5.2");
  });

  it("falls back to mihomo/1.19.24 and v2rayN/7.20.4 only on failed, empty, or placeholder responses and never sends Chrome UA", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.userAgent === "clash-verge/v2.5.2") {
        return { ok: true, content: "please update your client", headers: {} };
      }
      if (request.userAgent === "mihomo/1.19.24") {
        return { ok: false, error: "HTTP 502", responseStatus: 502 };
      }
      return { ok: true, content: ssLink("v2rayn"), headers: { "content-type": "text/plain" } };
    });

    const result = await importSubscriptionFromUrl({ url: "https://example.com/sub.yaml" }, { fetchText });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsedNodes.map((node) => node.name)).toEqual(["v2rayn"]);
    expect(fetchText.mock.calls.map(([req]) => req.userAgent)).toEqual([
      "clash-verge/v2.5.2",
      "mihomo/1.19.24",
      "v2rayN/7.20.4",
    ]);

    const triedUserAgents: string[] = [];
    const allFailedFetch = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      triedUserAgents.push(request.userAgent);
      return {
        ok: true,
        content: "proxies: []",
        headers: {},
      };
    });
    const failedResult = await importSubscriptionFromUrl({ url: "https://example.com/sub.yaml" }, { fetchText: allFailedFetch });
    expect(failedResult.ok).toBe(false);
    expect(triedUserAgents).toEqual(["clash-verge/v2.5.2", "mihomo/1.19.24", "v2rayN/7.20.4"]);
    expect(triedUserAgents.some((ua) => /Mozilla|Chrome/i.test(ua))).toBe(false);
  });

  it("sends strictly 1 request with explicit userAgent and never falls back even on failure", async () => {
    const okFetch = vi.fn(async (_request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => ({
      ok: true,
      content: mihomoYaml,
      headers: { "content-type": "text/yaml" },
    }));
    const okResult = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml", userAgent: "  CustomClash/1.0  " },
      { fetchText: okFetch }
    );
    expect(okResult.ok).toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(1);
    expect(okFetch).toHaveBeenCalledWith(expect.objectContaining({ userAgent: "CustomClash/1.0", purpose: "content" }));

    const failingFetch = vi.fn(async (_request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => ({
      ok: false,
      error: "HTTP 403",
      responseStatus: 403,
      publicReason: "forbidden",
    }));
    const failedResult = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml", userAgent: "CustomClash/1.0" },
      { fetchText: failingFetch, userAgents: ["clash-verge/v2.5.2", "mihomo/1.19.24"] }
    );
    expect(failedResult).toMatchObject({ ok: false, responseStatus: 403, publicReason: "forbidden" });
    expect(failingFetch).toHaveBeenCalledTimes(1);
    expect(failingFetch).toHaveBeenCalledWith(expect.objectContaining({ userAgent: "CustomClash/1.0" }));

    const placeholderFetch = vi.fn(async (_request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => ({
      ok: true,
      content: "please update your client",
      headers: {},
    }));
    const placeholderResult = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml", userAgent: "CustomClash/1.0" },
      { fetchText: placeholderFetch }
    );
    expect(placeholderResult.ok).toBe(false);
    expect(placeholderFetch).toHaveBeenCalledTimes(1);
    expect(placeholderFetch).toHaveBeenCalledWith(expect.objectContaining({ userAgent: "CustomClash/1.0" }));
  });

  it("returns structured network failures", async () => {
    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      {
        fetchText: async () => ({
          ok: false,
          error: "HTTP 403",
          publicReason: "blocked",
          responseStatus: 403,
        }),
      }
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.publicReason).toBe("blocked");
    expect(result.responseStatus).toBe(403);
    expect(result.errorInfo.category).toBe("network");
    expect(result.errorInfo.httpStatus).toBe(403);
  });

  it("rejects invalid urls before transport", async () => {
    const fetchText = vi.fn();
    const result = await importSubscriptionFromUrl({ url: "not a url" }, { fetchText });

    expect(result.ok).toBe(false);
    expect(fetchText).not.toHaveBeenCalled();
    if (result.ok) return;
    expect(result.error).toBe("无效的 url 格式");
    expect(result.errorInfo.category).toBe("format");
  });

  it("rejects non-http urls before transport", async () => {
    const fetchText = vi.fn();
    const result = await importSubscriptionFromUrl({ url: "file:///tmp/sub.yaml" }, { fetchText });

    expect(result.ok).toBe(false);
    expect(fetchText).not.toHaveBeenCalled();
    if (result.ok) return;
    expect(result.errorInfo.category).toBe("format");
  });

  it("returns parse failures when all fetched content is unusable placeholders", async () => {
    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      {
        userAgents: ["custom-agent"],
        fetchText: async () => ({
          ok: true,
          content: "请更新客户端后继续使用",
          headers: { " Content-Type ": "text/plain" },
        }),
      }
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorInfo.category).toBe("parse");
  });

  it("keeps the better parsed attempt and uses fallback URL for userinfo headers", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.purpose === "userinfo") {
        return {
          ok: true,
          content: "",
          headers: {
            " Subscription-Userinfo ": "upload=10; download=20; total=30",
            "bad-header": 42 as unknown as string,
          },
        };
      }
      if (request.userAgent === "first") {
        return {
          ok: true,
          content: [
            "proxies:",
            "  - name: first",
            "    type: trojan",
            "    server: first.example.com",
            "    port: 443",
            "    password: secret",
          ].join("\n"),
          headers: { "Content-Type": "text/yaml" },
        };
      }
      return {
        ok: true,
        content: mihomoYaml,
        headers: { "Content-Type": "application/yaml" },
      };
    });

    const result = await importSubscriptionFromUrl(
      {
        url: "https://example.com/sub.yaml",
        userinfoUserAgent: "userinfo-agent",
      },
      {
        fetchText,
        userAgents: ["first", "second"],
      }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsedNodes[0]?.name).toBe("first");
    expect(result.headers["content-type"]).toBe("text/yaml");
    expect(result.headers["subscription-userinfo"]).toContain("total=30");
    expect(fetchText).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: "userinfo",
        url: "https://example.com/sub.yaml",
        userAgent: "userinfo-agent",
        timeoutMs: 8000,
      })
    );
  });

  it("ignores invalid supplemental userinfo URLs", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.purpose === "userinfo") throw new Error("userinfo should not be fetched");
      return { ok: true, content: mihomoYaml, headers: { "content-type": "text/yaml" } };
    });

    const result = await importSubscriptionFromUrl(
      {
        url: "https://example.com/sub.yaml",
        userinfoUrl: "not a url",
      },
      { fetchText }
    );

    expect(result.ok).toBe(true);
    expect(fetchText).toHaveBeenCalledTimes(1);
  });

  it("prefers later usable attempts over failed transport attempts", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.userAgent === "bad") {
        return { ok: false, error: "HTTP 500", responseStatus: 500, publicReason: null };
      }
      return { ok: true, content: mihomoYaml, headers: { " ": "ignored", "Content-Type": "text/yaml" } };
    });

    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      { fetchText, userAgents: ["bad", "good"] }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsedNodes[0]?.name).toBe("node-a");
    expect(result.headers).toEqual({ "content-type": "text/yaml" });
  });

  it("stops immediately on the first usable attempt without polling later candidates", async () => {
    const oneNode = [
      "proxies:",
      "  - name: first",
      "    type: trojan",
      "    server: first.example.com",
      "    port: 443",
      "    password: secret",
    ].join("\n");
    const twoNodes = [
      "proxies:",
      "  - name: second-a",
      "    type: trojan",
      "    server: second-a.example.com",
      "    port: 443",
      "    password: secret",
      "  - name: second-b",
      "    type: trojan",
      "    server: second-b.example.com",
      "    port: 443",
      "    password: secret",
    ].join("\n");
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => ({
      ok: true,
      content: request.userAgent === "first" ? oneNode : twoNodes,
      headers: {},
    }));

    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      { fetchText, userAgents: ["first", "second"] }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsedNodes.map((node) => node.name)).toEqual(["first"]);
    expect(fetchText).toHaveBeenCalledTimes(1);
  });

  it("returns fallback parse failures for empty parsed content and missing content", async () => {
    let result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      {
        fetchText: async () => ({
          ok: true,
          content: "",
          headers: {},
        }),
        userAgents: ["empty"],
      }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("未解析到有效节点");
      expect(result.errorInfo.category).toBe("parse");
    }

    result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      {
        fetchText: async () => ({
          ok: true,
          error: "",
          responseStatus: 204,
        }),
        userAgents: ["missing-content"],
      }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("获取 url 失败");
      expect(result.responseStatus).toBe(204);
    }
  });

  it("ignores failed supplemental userinfo fetches and uses the default user agent", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.purpose === "userinfo") {
        return { ok: false, error: "userinfo failed", headers: { "subscription-userinfo": "total=1" } };
      }
      return { ok: true, content: mihomoYaml, headers: { "content-type": "text/yaml" } };
    });

    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml", userinfoUrl: "https://example.com/userinfo" },
      { fetchText, userAgents: ["ok"], timeoutMs: 20_000 }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.headers).not.toHaveProperty("subscription-userinfo");
    expect(fetchText).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: "userinfo",
        userAgent: "clash-verge/v2.5.2",
        timeoutMs: 8000,
      })
    );

    const customUaFetch = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.purpose === "userinfo") {
        return { ok: true, content: "", headers: { "subscription-userinfo": "total=99" } };
      }
      return { ok: true, content: mihomoYaml, headers: { "content-type": "text/yaml" } };
    });
    const customUaResult = await importSubscriptionFromUrl(
      {
        url: "https://example.com/sub.yaml",
        userAgent: " FlClash/v0.8.86 clash-verge ",
        userinfoUrl: "https://example.com/userinfo",
      },
      { fetchText: customUaFetch }
    );
    expect(customUaResult.ok).toBe(true);
    expect(customUaFetch).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: "userinfo",
        userAgent: "FlClash/v0.8.86 clash-verge",
      })
    );
  });

  it("keeps an unusable parsed attempt over a later transport failure", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => {
      if (request.userAgent === "empty") {
        return { ok: true, content: "", headers: undefined };
      }
      return { ok: false, error: "HTTP 500", responseStatus: 500, publicReason: "HTTP 500" };
    });

    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      { fetchText, userAgents: ["empty", "failed"] }
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("未解析到有效节点");
    expect(result.errorInfo.category).toBe("parse");
  });

  it("keeps the first transport failure when every attempt fails", async () => {
    const fetchText = vi.fn(async (request: SourceImportTransportRequest): Promise<SourceImportTransportResult> => ({
      ok: false,
      error: request.userAgent === "first" ? "HTTP 502" : "HTTP 403",
      responseStatus: request.userAgent === "first" ? 502 : 403,
      publicReason: request.userAgent === "first" ? "bad gateway" : "blocked",
    }));

    const result = await importSubscriptionFromUrl(
      { url: "https://example.com/sub.yaml" },
      { fetchText, userAgents: ["first", "second"] }
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("HTTP 502");
    expect(result.responseStatus).toBe(502);
    expect(result.publicReason).toBe("bad gateway");
  });
});

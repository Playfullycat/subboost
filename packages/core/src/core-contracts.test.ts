import { describe, expect, it } from "vitest";
import * as coreRoot from "./index";
import {
  DEFAULT_NODE_NAME_TEMPLATE,
  formatNodeNameFromTemplate,
} from "./node-name-template";
import {
  normalizeGroupNameWithDefaultEmoji,
  resolveProxyGroupModuleName,
  splitLeadingEmoji,
} from "./proxy-group-name";
import {
  buildNodeContentKey,
  buildScopedNodeIdentityKey,
  stableJsonStringify,
} from "./node-identity";
import { getModulesForTemplate } from "./generator/proxy-groups";
import {
  chooseFallbackPolicyTarget,
  createPolicyTargetResolver,
  uniquePolicyTargets,
  withBuiltinPolicyTargets,
} from "./generator/policy-targets";
import {
  builtinIdToType,
  getBuiltinTemplateId,
  getBuiltinTemplateSummaryMetadata,
  isBuiltinTemplateId,
} from "./templates/builtin";
import {
  TEMPLATES,
  countTemplateRules,
  getTemplate,
  getTemplateList,
  validateTemplateConfig,
} from "./templates";
import {
  DEFAULT_RULE_PROVIDER_BASE_URL,
  RULE_CATEGORIES,
  RULE_PROVIDER_CONFIG,
  buildGeoxUrlsFromRuleProviderBaseUrl,
} from "./rules/metadata";
import {
  buildRuleSetUrlFromPath,
  collectCustomRoutingRuleSets,
  extractRuleSetPathFromUrl,
  getRuleSetTargetValue,
  normalizeRuleSetPathInput,
  parseRuleSetTargetValue,
} from "./rules/custom-routing-rule-sets";
import { normalizeMihomoStringScalar } from "./mihomo/string-scalar";
import { normalizeProtocolFields } from "./mihomo/protocol-fields";
import { isMihomoSupportedProxyNode, sanitizeMihomoProxyNode } from "./mihomo/proxy-sanitizer";
import { buildMihomoEchOptsFromShareValue } from "./mihomo/ech";
import { getValidDialerRelayGroupNames } from "./subscription/dialer-relay-group-names";
import { getUtcMsForZonedDayStart } from "./time/beijing";
import { normalizeCustomRuleValue } from "./rules/custom-rule-value";
import {
  AUTO_UPDATE_NODE_QUOTA_DISABLED_REASON,
  AUTO_UPDATE_NODE_QUOTA_FAILURE_THRESHOLD,
} from "./subscription/auto-update-failure-policy";
import {
  autoUpdateIntervalHoursToSeconds,
  autoUpdateIntervalSecondsToHours,
  formatAutoUpdateIntervalHoursLabel,
  getAutoUpdateIntervalPolicyMinLabel,
  getMinAutoUpdateIntervalLabel,
  resolveAutoUpdateIntervalPolicy,
} from "./subscription/auto-update-interval";
import { canonicalizeParsedNode } from "./parser/canonical-fields";
import { parseSubscriptionContentByRegistry } from "./parser/content-parsers";
import { parseSSR } from "./parser/protocols/ssr";
import {
  isDisabledCustomProxyGroupTarget,
  resolveProxyGroupTargetName,
} from "./proxy-group-targets";
import { buildLocalCnRuleCandidates } from "./rules/cn-candidate-utils";
import { resolvePersistedCnIpNoResolve } from "./rules/cn-ip-rule";

describe("node and proxy group naming contracts", () => {
  it("formats imported node names from templates", () => {
    expect(DEFAULT_NODE_NAME_TEMPLATE).toBe("[{tag}]{name}");
    expect(formatNodeNameFromTemplate({ originName: " Node ", tag: " Airport " })).toBe("[Airport]Node");
    expect(formatNodeNameFromTemplate({ originName: "Node", tag: "", template: "[{tag}]-{name}" })).toBe("Node");
    expect(formatNodeNameFromTemplate({ originName: "Node", tag: "A", template: "   " })).toBe("[A]Node");
    expect(formatNodeNameFromTemplate({ originName: "   ", tag: "A" })).toBe("");
  });

  it("splits and resolves emoji-prefixed group names", () => {
    expect(splitLeadingEmoji("")).toEqual({
      emoji: "",
      label: "",
      hasEmojiPrefix: false,
    });
    expect(splitLeadingEmoji("🚀 Node Select")).toEqual({
      emoji: "🚀",
      label: "Node Select",
      hasEmojiPrefix: true,
    });
    expect(splitLeadingEmoji("US Node Select")).toEqual({
      emoji: "",
      label: "US Node Select",
      hasEmojiPrefix: false,
    });
    expect(resolveProxyGroupModuleName({ emoji: "🚀", name: "节点选择" }, "Auto")).toBe("🚀 Auto");
    expect(resolveProxyGroupModuleName({ emoji: "🚀", name: "节点选择" }, "🧪 Lab")).toBe("🧪 Lab");
    expect(resolveProxyGroupModuleName({ emoji: "", name: "Plain" }, " ")).toBe("Plain");
    expect(normalizeGroupNameWithDefaultEmoji("Auto", "⚡")).toEqual({ full: "⚡ Auto", emoji: "⚡" });
    expect(normalizeGroupNameWithDefaultEmoji("🧪 Lab", "")).toEqual({ full: "🧪 Lab", emoji: "🧪" });
    expect(normalizeGroupNameWithDefaultEmoji("Name", "")).toEqual({ full: "🧩 Name", emoji: "🧩" });
    expect(normalizeGroupNameWithDefaultEmoji("", "")).toEqual({ full: "", emoji: "🧩" });
    expect(normalizeGroupNameWithDefaultEmoji(null as never, null as never)).toEqual({ full: "", emoji: "🧩" });
    expect(splitLeadingEmoji(null as never)).toEqual({ emoji: "", label: "", hasEmojiPrefix: false });
    expect(resolveProxyGroupModuleName({ emoji: "🚀", name: "Plain" })).toBe("Plain");
  });

  it("builds stable node identity and policy target fallbacks", () => {
    const circular: Record<string, unknown> = { b: 2, a: { z: 1 } };
    circular.self = circular;
    expect(stableJsonStringify(circular)).toBe('{"a":{"z":1},"b":2,"self":null}');

    const node = {
      name: "Display",
      type: "ss",
      server: "ss.example.com",
      port: 8388,
      sni: "sni.example.com",
      servername: "server.example.com",
      _meta: "skip",
    };
    expect(buildNodeContentKey(node as never, { ignoreServer: true, ignorePort: true })).toContain(
      '"servername":"server.example.com"'
    );
    expect(buildNodeContentKey(node as never, { ignoreSni: true, ignoreServername: true })).not.toContain("sni");
    expect(buildScopedNodeIdentityKey(" source-a ", node as never)).toContain("source-a\u0000");

    expect(uniquePolicyTargets([" Proxy ", "Proxy", "", 1 as never, "DIRECT"])).toEqual(["Proxy", "DIRECT"]);
    expect(createPolicyTargetResolver()(" Proxy ")).toBe("Proxy");
    expect(
      createPolicyTargetResolver({
        availablePolicyTargets: ["Proxy", "DIRECT"],
        fallbackPolicyTarget: "Proxy",
      })("Missing")
    ).toBe("Proxy");
    expect(
      createPolicyTargetResolver({
        availablePolicyTargets: ["DIRECT"],
        fallbackPolicyTarget: "Missing",
      })("Missing")
    ).toBe("DIRECT");
    expect(chooseFallbackPolicyTarget([" ", "Proxy"], ["DIRECT", "Proxy"])).toBe("Proxy");
    expect(chooseFallbackPolicyTarget(["Missing"], ["Proxy"])).toBe("DIRECT");
    expect(withBuiltinPolicyTargets(["Proxy", "DIRECT"])).toEqual(["Proxy", "DIRECT", "REJECT"]);
  });
});

describe("builtin template contracts", () => {
  it("maps builtin ids and returns stable public metadata", () => {
    expect(getBuiltinTemplateId("minimal")).toBe("builtin-minimal");
    expect(builtinIdToType("builtin-standard")).toBe("standard");
    expect(builtinIdToType("missing")).toBeNull();
    expect(isBuiltinTemplateId("builtin-full")).toBe(true);
    expect(isBuiltinTemplateId("custom-template")).toBe(false);
    expect(getBuiltinTemplateSummaryMetadata()).toEqual({
      downloads: 0,
      engagementCount: 0,
      createdAt: "2026-06-01T00:00:00.000Z",
      tags: ["内置"],
      isOfficial: true,
      isPublic: true,
    });
  });

  it("lists and validates preset templates", () => {
    const list = getTemplateList();

    expect(list.map((item) => item.id)).toEqual(["minimal", "standard", "full"]);
    expect(list[0]).toMatchObject({
      id: "minimal",
      name: TEMPLATES.minimal.name,
      groupCount: getModulesForTemplate("minimal").length,
    });
    expect(list[0].ruleCount).toBe(countTemplateRules(TEMPLATES.minimal.groups));
    expect(countTemplateRules(["select", "cn", "final"], true)).toBe(countTemplateRules(["select", "cn", "final"], false) + 1);
    expect(countTemplateRules(["select", "missing", "final"], true)).toBe(0);
    expect(getTemplate("minimal")).toBe(TEMPLATES.minimal);
    expect(getTemplate("missing" as never)).toBe(TEMPLATES.standard);
    expect(validateTemplateConfig({ name: "Custom", groups: ["select", "final"] })).toEqual({
      valid: true,
      errors: [],
    });
    expect(validateTemplateConfig({ name: " ", groups: [] })).toEqual({
      valid: false,
      errors: [
        "模板名称不能为空",
        "至少需要选择一个代理组",
        '必须包含 "select" 代理组',
        '必须包含 "final" 代理组',
      ],
    });
  });
});

describe("custom routing rule set contracts", () => {
  it("normalizes rule set targets, paths, and URLs", () => {
    expect(getRuleSetTargetValue({ kind: "module", id: "select" })).toBe("module:select");
    expect(parseRuleSetTargetValue(" custom: group-a ")).toEqual({ kind: "custom", id: "group-a" });
    expect(parseRuleSetTargetValue(" filtered: fast ")).toBeNull();
    expect(parseRuleSetTargetValue("module:")).toBeNull();
    expect(parseRuleSetTargetValue("bad:value")).toBeNull();
    expect(extractRuleSetPathFromUrl("https://example.com/geo/geosite/youtube.mrs?raw=1")).toBe(
      "https://example.com/geo/geosite/youtube.mrs?raw=1"
    );
    expect(normalizeRuleSetPathInput("/geoip/private.mrs")).toBe("geoip/private.mrs");
    expect(buildRuleSetUrlFromPath("geosite/youtube.mrs", "https://rules.example.com/geo/")).toBe(
      "https://rules.example.com/geo/geosite/youtube.mrs"
    );
    expect(buildRuleSetUrlFromPath("https://cdn.example.com/geosite/youtube.mrs", DEFAULT_RULE_PROVIDER_BASE_URL)).toBe(
      "https://cdn.example.com/geosite/youtube.mrs"
    );
  });

  it("collects module and custom routing rule sets", () => {
    const moduleId = getModulesForTemplate("minimal")[0];
    const items = collectCustomRoutingRuleSets({
      proxyGroupNameOverrides: {
        [moduleId]: "Renamed",
      },
      customProxyGroups: [
        {
          id: "custom",
          name: "Custom",
          emoji: "C",
          groupType: "select",
        },
      ],
      customRuleSets: [
        {
          id: "private",
          name: "",
          behavior: "ipcidr",
          path: "https://rules.example.com/geo/geoip/private.mrs",
          target: "🚀 Renamed",
          noResolve: true,
        },
        {
          id: "youtube",
          name: "YouTube",
          behavior: "domain",
          path: "https://rules.example.com/geo/geosite/youtube.mrs?download=1",
          target: "Custom",
        },
        {
          id: "telegram",
          name: "Telegram",
          behavior: "ipcidr",
          path: "geoip/telegram.mrs",
          target: { kind: "custom", id: "custom" },
          noResolve: true,
        },
      ],
    });

    expect(items).toContainEqual({
      key: "custom-rule-set:private",
      source: { kind: "custom-rule-set", id: "private" },
      id: "private",
      rawTarget: "🚀 Renamed",
      name: "private",
      behavior: "ipcidr",
      path: "https://rules.example.com/geo/geoip/private.mrs",
      target: {
        kind: "module",
        id: moduleId,
        name: expect.stringContaining("Renamed"),
        value: `module:${moduleId}`,
      },
      noResolve: true,
    });
    expect(items).toContainEqual({
      key: "custom-rule-set:youtube",
      source: { kind: "custom-rule-set", id: "youtube" },
      id: "youtube",
      rawTarget: "Custom",
      name: "YouTube",
      behavior: "domain",
      path: "https://rules.example.com/geo/geosite/youtube.mrs?download=1",
      target: {
        kind: "custom",
        id: "custom",
        name: "Custom",
        value: "custom:custom",
      },
      noResolve: false,
    });
    expect(items.filter((item) => item.id === "telegram")).toHaveLength(1);
    expect(items.find((item) => item.id === "telegram")?.target).toMatchObject({
      kind: "custom",
      id: "custom",
      name: "Custom",
      value: "custom:custom",
    });

    const filteredInvalid = collectCustomRoutingRuleSets({
      customProxyGroups: [
        { id: "blank", name: "   ", emoji: "", groupType: "select" },
      ],
      customRuleSets: [
        { id: "", name: "No ID", behavior: "domain", path: "geosite/google.mrs", target: "DIRECT" },
        { id: "bad-mod", name: "Bad Mod", behavior: "domain", path: "geosite/google.mrs", target: { kind: "module", id: "missing" } },
        { id: "bad-custom", name: "Bad Custom", behavior: "domain", path: "geosite/google.mrs", target: { kind: "custom", id: "missing" } },
        { id: "blank-custom", name: "Blank Custom", behavior: "domain", path: "geosite/google.mrs", target: { kind: "custom", id: "blank" } },
        { id: "empty-target", name: "Empty Target", behavior: "domain", path: "geosite/google.mrs", target: "   " },
        { id: "unknown-str", name: "Unknown Str", behavior: "domain", path: "geosite/google.mrs", target: "No Such Group" },
        { id: "yaml-fmt", name: "YAML Rule", behavior: "classical", format: "yaml", path: "https://rules.example.com/a.yaml", target: { kind: "module", id: moduleId } },
      ],
    });
    expect(filteredInvalid).toHaveLength(1);
    expect(filteredInvalid[0]).toMatchObject({ id: "yaml-fmt", format: "yaml" });
  });

  it("normalizes Mihomo string scalars and WireGuard/Snell protocol aliases", () => {
    expect(normalizeMihomoStringScalar("secret")).toBe("secret");
    expect(normalizeMihomoStringScalar(123456)).toBe("123456");
    expect(normalizeMihomoStringScalar(1.5)).toBeUndefined();
    expect(normalizeMihomoStringScalar({ bad: true })).toBeUndefined();

    expect(
      normalizeProtocolFields({
        type: "wireguard",
        keepalive: "25",
        reserved: "bad",
        peers: [null, { server: "wg.example.com", reserved: [1, 2, 3] }, { server: "wg2.example.com", reserved: "bad" }],
      })
    ).toEqual({
      type: "wireguard",
      "persistent-keepalive": 25,
      peers: [null, { server: "wg.example.com", reserved: [1, 2, 3] }, { server: "wg2.example.com" }],
    });

    expect(
      normalizeProtocolFields({
        type: "snell",
        "shadow-tls-version": 3,
        "shadow-tls-sni": "sni.example.com",
        "shadow-tls-password": "pw",
      })
    ).toEqual({
      type: "snell",
      "obfs-opts": { mode: "shadow-tls", version: 3, host: "sni.example.com", password: "pw" },
    });

    const wgKey = `${"A".repeat(43)}=`;
    expect(
      isMihomoSupportedProxyNode({
        name: "WG Bad Peer PSK",
        type: "wireguard",
        "private-key": wgKey,
        peers: [{ server: "wg.example.com", port: 51820, "public-key": wgKey, "pre-shared-key": "bad" }],
      } as never)
    ).toBe(false);
    expect(
      isMihomoSupportedProxyNode({
        name: "SSH Empty HostKey",
        type: "ssh",
        server: "ssh.example.com",
        port: 22,
        username: "root",
        password: "pw",
        "host-key": [],
      } as never)
    ).toBe(true);
    expect(
      isMihomoSupportedProxyNode({
        name: "SSH Bad HostKey",
        type: "ssh",
        server: "ssh.example.com",
        port: 22,
        username: "root",
        password: "pw",
        "host-key": "bad-key",
      } as never)
    ).toBe(false);
    expect(
      isMihomoSupportedProxyNode({
        name: "VLESS Bad Reality",
        type: "vless",
        server: "vless.example.com",
        port: 443,
        uuid: "11111111-1111-4111-8111-111111111111",
        "reality-opts": { "public-key": "bad" },
      } as never)
    ).toBe(false);
    expect(
      isMihomoSupportedProxyNode(
        sanitizeMihomoProxyNode({
          name: "WG Bad Keepalive",
          type: "wireguard",
          server: "wg.example.com",
          port: 51820,
          "private-key": wgKey,
          "public-key": wgKey,
          keepalive: -5,
        }) as never
      )
    ).toBe(false);

    for (const malformedEch of [
      "ech.example.com+1https://dns.google/dns-query",
      "ech.example.com+ht!p://dns.google/dns-query",
      "ech.example.com+https://",
      "ech.example.com+https:///dns-query",
      "ech.example.com+https://bad host/dns-query",
    ]) {
      expect(buildMihomoEchOptsFromShareValue(malformedEch)).toEqual({ enable: true });
    }

    expect([
      ...getValidDialerRelayGroupNames({
        customProxyGroups: [{ name: 123 }],
        enabledGroups: [123, "auto"],
        proxyGroupNameOverrides: { auto: 123 },
      }),
    ]).toEqual(["⚡ 自动选择"]);

    expect(getUtcMsForZonedDayStart("2026-04-05", "Australia/Sydney")).toBe(Date.UTC(2026, 3, 4, 13, 0, 0));
    expect(normalizeCustomRuleValue("AND", "((NOT,()),(NETWORK,UDP))").ok).toBe(false);
    expect(normalizeCustomRuleValue("AND", "((DOMAIN-REGEX,   ),(NETWORK,UDP))").ok).toBe(false);
  });

  it("enforces auto-update interval policies and canonicalizes TLS/SSR edge variants", () => {
    expect(AUTO_UPDATE_NODE_QUOTA_FAILURE_THRESHOLD).toBe(3);
    expect(AUTO_UPDATE_NODE_QUOTA_DISABLED_REASON).toContain("配额");
    expect(getMinAutoUpdateIntervalLabel(true)).toBe("1 小时");
    expect(getMinAutoUpdateIntervalLabel(false)).toBe("12 小时");
    expect(formatAutoUpdateIntervalHoursLabel(12)).toBe("12 小时");
    expect(formatAutoUpdateIntervalHoursLabel(0.5)).toBe("0.5 小时");
    expect(resolveAutoUpdateIntervalPolicy(true)).toMatchObject({ minHours: 1, defaultHours: 24 });
    expect(collectCustomRoutingRuleSets({ customRuleSets: null as never, customProxyGroups: [] })).toEqual([]);
    const customPolicy = resolveAutoUpdateIntervalPolicy(false, {
      defaultHours: 6,
      minHours: 0.5,
      stepHours: 0.5,
      requireIntegerHours: false,
    });
    expect(getAutoUpdateIntervalPolicyMinLabel(customPolicy)).toBe("0.5 小时");
    expect(autoUpdateIntervalSecondsToHours(1800)).toBe(0.5);
    expect(autoUpdateIntervalHoursToSeconds(0.5)).toBe(1800);

    expect(canonicalizeParsedNode(null as never)).toBeNull();
    expect(canonicalizeParsedNode({ type: "trojan", "tls-verification": true })).toMatchObject({ "skip-cert-verify": false });
    expect(canonicalizeParsedNode({ type: "trojan", "tls-verification": "off" })).toMatchObject({ "skip-cert-verify": true });
    expect(canonicalizeParsedNode({ type: "trojan", "tls-verification": "on" })).toMatchObject({ "skip-cert-verify": false });
    expect(canonicalizeParsedNode({ type: "trojan", "tls-verification": "maybe" })).not.toHaveProperty("skip-cert-verify");
    expect(canonicalizeParsedNode({ type: "trojan", "tls-verification": 1 })).not.toHaveProperty("skip-cert-verify");

    expect(() => parseSSR("ss://wrong")).toThrow("无效的 SSR 链接");
    expect(() => parseSSR("ssr://   ")).toThrow("无效的 SSR 链接");
    expect(() => parseSSR("ssr://a")).toThrow("无效的 SSR 链接格式");
    expect(() => parseSSR(`ssr://${Buffer.from(":8388:origin:aes-256-cfb:plain:cHc").toString("base64")}`)).toThrow("缺少服务器地址");
    expect(() => parseSSR(`ssr://${Buffer.from("example.com:99999:origin:aes-256-cfb:plain:cHc").toString("base64")}`)).toThrow("无效的端口号");
    const rawSsr = Buffer.from("[2001:db8::1]:8388::: :cHc?flag&&=skip&remark=cmVtYXJr&protocol-param=cDE&obfs-param=bzE").toString("base64");
    expect(parseSSR(`ssr://${rawSsr}`)).toMatchObject({
      server: "2001:db8::1",
      port: 8388,
      protocol: "origin",
      cipher: "aes-256-cfb",
      obfs: "plain",
      password: "pw",
      name: "remark",
    });

    expect(isDisabledCustomProxyGroupTarget("DIRECT", { moduleNames: {} })).toBe(false);
    expect(resolveProxyGroupTargetName("", { moduleNames: {} })).toBe("");
    expect(resolveProxyGroupTargetName({ kind: "custom", id: "missing" }, { moduleNames: {} })).toBe("");
    expect(resolvePersistedCnIpNoResolve(null, true)).toBe(true);
    expect(buildLocalCnRuleCandidates({ moduleIds: [] }).length).toBeGreaterThan(4);
    expect(parseSubscriptionContentByRegistry("proxies:\n  - [unclosed").errors[0]).toContain("YAML 解析错误");
  });

  it("exposes stable rule provider metadata and root package barrel exports", () => {
    expect(DEFAULT_RULE_PROVIDER_BASE_URL).toBe(RULE_PROVIDER_CONFIG.baseUrl);
    expect(RULE_PROVIDER_CONFIG.directories).toEqual({ geosite: "geosite", geoip: "geoip" });
    expect(RULE_CATEGORIES.ads).toEqual({ name: "广告拦截", emoji: "🛑" });
    expect(buildGeoxUrlsFromRuleProviderBaseUrl().geosite).toBe(
      "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat"
    );
    expect(coreRoot.DEFAULT_BASE_CONFIG_YAML).toContain("use-hosts: true");
    expect(typeof coreRoot.generateClashConfig).toBe("function");
    expect(typeof coreRoot.getTemplateList).toBe("function");
  });
});

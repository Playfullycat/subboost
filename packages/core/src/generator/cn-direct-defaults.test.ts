import { describe, expect, it } from "vitest";
import { generateClashConfig } from "./index";
import { generateRules } from "./rules";
import {
  DEFAULT_CN_DNS_POLICY_KEY,
  DEFAULT_DNS_CONFIG,
  LEGACY_DEFAULT_DNS_CONFIG_V1,
  LEGACY_DEFAULT_DNS_CONFIG_V2,
  isLegacyDefaultDnsConfig,
} from "./dns";
import { loadMihomoYaml } from "@subboost/core/config/yaml-schema";
import {
  DEFAULT_BASE_CONFIG_YAML,
  DEFAULT_SUBBOOST_CONFIG,
  LEGACY_DEFAULT_BASE_CONFIG_YAML_V1,
  LEGACY_DEFAULT_BASE_CONFIG_YAML_V2,
  migrateLegacyDefaultBaseConfigYaml,
} from "@subboost/core/config/defaults";
import {
  CN_IP_RULE_VERSION,
  readPersistedCnIpNoResolve,
  resolvePersistedCnIpNoResolve,
} from "@subboost/core/rules/cn-ip-rule";
import {
  DEFAULT_RULE_PROVIDER_BASE_URL,
  RULE_PROVIDER_BASE_URL_PRESETS,
  migrateLegacyRuleProviderBaseUrl,
} from "@subboost/core/rules/metadata";
import { validateSubBoostTemplateConfig } from "@subboost/core/templates/config-template";
import { buildDefaultSubBoostTemplateConfig } from "@subboost/core/config/defaults";
import type { ParsedNode } from "@subboost/core/types/node";

const LEGACY_RULE_BASE_URL = "https://github.com/MetaCubeX/meta-rules-dat/raw/refs/heads/meta/geo";
const MODULES = [
  "select",
  "auto",
  "ad",
  "private",
  "cn",
  "ai",
  "google",
  "gaming-console",
  "apple",
  "microsoft",
  "steam",
  "discord",
  "cloud",
  "global",
  "final",
];

const node = { name: "Node", type: "ss", server: "ss.example.com", port: 8388, cipher: "aes-128-gcm", password: "secret" } as ParsedNode;

function rules(options: Partial<Parameters<typeof generateRules>[0]> = {}) {
  return generateRules({
    enabledModules: MODULES,
    customRules: [],
    experimentalCnUseCnRuleSet: true,
    ...options,
  });
}

const indexOfRule = (list: string[], prefix: string) => list.findIndex((rule) => rule.startsWith(prefix));

describe("CN direct rule ordering", () => {
  it("puts private first, then custom rules before ads, then CN domains before foreign services, and cloud before global", () => {
    const list = rules({
      customRules: [{ id: "c1", type: "DOMAIN-SUFFIX", value: "allow.example.cn", target: "DIRECT" }],
    });
    const firstServiceRule = indexOfRule(list, "RULE-SET,openai,");
    expect(indexOfRule(list, "RULE-SET,private,")).toBeLessThan(indexOfRule(list, "DOMAIN-SUFFIX,allow.example.cn,"));
    expect(indexOfRule(list, "DOMAIN-SUFFIX,allow.example.cn,")).toBeLessThan(indexOfRule(list, "RULE-SET,category-ads-all,"));
    expect(indexOfRule(list, "RULE-SET,category-ads-all,")).toBeLessThan(indexOfRule(list, "RULE-SET,geolocation-cn,"));

    for (const prefix of [
      "RULE-SET,geolocation-cn,",
      "RULE-SET,apple@cn,",
      "RULE-SET,microsoft@cn,",
      "RULE-SET,google@cn,",
      "RULE-SET,steam@cn,",
      "RULE-SET,category-games@cn,",
      "RULE-SET,amazon@cn,",
      "RULE-SET,cn,",
    ]) {
      const index = indexOfRule(list, prefix);
      expect(index, prefix).toBeGreaterThanOrEqual(0);
      expect(index, prefix).toBeLessThan(firstServiceRule);
    }
    expect(indexOfRule(list, "RULE-SET,apple@cn,")).toBeLessThan(indexOfRule(list, "RULE-SET,apple,"));
    expect(indexOfRule(list, "RULE-SET,microsoft@cn,")).toBeLessThan(indexOfRule(list, "RULE-SET,microsoft,"));
    expect(indexOfRule(list, "RULE-SET,xbox,")).toBeLessThan(indexOfRule(list, "RULE-SET,microsoft,"));
    expect(indexOfRule(list, "RULE-SET,discord,")).toBeLessThan(indexOfRule(list, "RULE-SET,cloudflare-ip,"));
    expect(indexOfRule(list, "RULE-SET,cloudflare-ip,")).toBeLessThan(indexOfRule(list, "RULE-SET,geolocation-!cn,"));
    expect(indexOfRule(list, "RULE-SET,cn,")).toBeLessThan(indexOfRule(list, "RULE-SET,geolocation-!cn,"));
    expect(indexOfRule(list, "RULE-SET,category-ai-!cn,")).toBeGreaterThanOrEqual(0);
  });

  it("defers the CN IP rule after all domain rules and resolves by default", () => {
    const list = rules();
    expect(list.at(-1)).toMatch(/^MATCH,/);
    expect(list.at(-2)).toBe("RULE-SET,cn-ip,🔒 国内服务");
    expect(indexOfRule(list, "RULE-SET,geolocation-!cn,")).toBeLessThan(list.length - 2);
    expect(DEFAULT_SUBBOOST_CONFIG.cnIpNoResolve).toBe(false);
  });

  it("keeps explicit no-resolve and private IP no-resolve", () => {
    const list = rules({ cnIpNoResolve: true });
    expect(list.at(-2)).toBe("RULE-SET,cn-ip,🔒 国内服务,no-resolve");
    expect(list.find((rule) => rule.startsWith("RULE-SET,private-ip,"))).toMatch(/,no-resolve$/);
  });

  it("normalizes legacy category-ai-chat-!cn builtin rule edit keys", () => {
    const template = buildDefaultSubBoostTemplateConfig("standard");
    const validated = validateSubBoostTemplateConfig({
      ...template,
      builtinRuleEdits: { "module:ai:category-ai-chat-!cn": { enabled: false } },
    });
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.config.builtinRuleEdits).toEqual({
        "module:ai:category-ai-!cn": { enabled: false },
      });
    }
  });
});

describe("cnIpNoResolve persistence migration", () => {
  it("treats legacy true as unset and keeps versioned values", () => {
    expect(readPersistedCnIpNoResolve({ cnIpNoResolve: true })).toBeUndefined();
    expect(readPersistedCnIpNoResolve({ cnIpNoResolve: false })).toBe(false);
    expect(readPersistedCnIpNoResolve({ cnIpNoResolve: true, cnIpRuleVersion: CN_IP_RULE_VERSION })).toBe(true);
    expect(readPersistedCnIpNoResolve({})).toBeUndefined();
    expect(readPersistedCnIpNoResolve(null)).toBeUndefined();
  });

  it("falls back only when the field is missing", () => {
    expect(resolvePersistedCnIpNoResolve({}, true)).toBe(true);
    expect(resolvePersistedCnIpNoResolve({ cnIpNoResolve: true }, true)).toBe(false);
    expect(resolvePersistedCnIpNoResolve({ cnIpNoResolve: true, cnIpRuleVersion: CN_IP_RULE_VERSION }, false)).toBe(true);
  });
});

describe("default DNS", () => {
  it("separates private, CN, and IP-based overseas DoH without fallback", () => {
    expect(DEFAULT_DNS_CONFIG).toMatchObject({
      "cache-algorithm": "arc",
      "use-system-hosts": true,
      "respect-rules": true,
      "direct-nameserver-follow-policy": true,
      "nameserver-policy": {
        "geosite:private": ["system"],
        [DEFAULT_CN_DNS_POLICY_KEY]: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"],
      },
      nameserver: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query"],
    });
    expect(DEFAULT_DNS_CONFIG).not.toHaveProperty("fallback");
    expect(DEFAULT_DNS_CONFIG).not.toHaveProperty("fallback-filter");
    expect(DEFAULT_DNS_CONFIG.nameserver).not.toContain("8.8.8.8");
    expect(DEFAULT_DNS_CONFIG["fake-ip-filter"]?.slice(0, 2)).toEqual(["geosite:private", "geosite:connectivity-check"]);
  });

  it("keeps the editor YAML and the generated default in sync", () => {
    expect((loadMihomoYaml(DEFAULT_BASE_CONFIG_YAML) as { dns: unknown }).dns).toEqual(DEFAULT_DNS_CONFIG);
    expect(isLegacyDefaultDnsConfig((loadMihomoYaml(LEGACY_DEFAULT_BASE_CONFIG_YAML_V1) as { dns: unknown }).dns)).toBe(true);
    expect(isLegacyDefaultDnsConfig((loadMihomoYaml(LEGACY_DEFAULT_BASE_CONFIG_YAML_V2) as { dns: unknown }).dns)).toBe(true);
    expect(isLegacyDefaultDnsConfig(DEFAULT_DNS_CONFIG)).toBe(false);
  });

  it("upgrades untouched V1 and V2 legacy DNS sections and leaves customized DNS alone", () => {
    const legacyV1 = generateClashConfig({ nodes: [node], userConfig: { dnsYaml: LEGACY_DEFAULT_BASE_CONFIG_YAML_V1 } });
    expect(legacyV1.dns).toEqual(DEFAULT_DNS_CONFIG);
    expect(legacyV1["geo-auto-update"]).toBe(true);
    expect(legacyV1.sniffer?.["skip-domain"]).toEqual(["Mijia Cloud", "+.push.apple.com"]);

    const legacyV2 = generateClashConfig({ nodes: [node], userConfig: { dnsYaml: LEGACY_DEFAULT_BASE_CONFIG_YAML_V2 } });
    expect(legacyV2.dns).toEqual(DEFAULT_DNS_CONFIG);
    expect(legacyV2["geo-auto-update"]).toBe(true);
    expect(legacyV2.profile?.["store-fake-ip"]).toBe(true);

    const customV1 = { ...LEGACY_DEFAULT_DNS_CONFIG_V1, nameserver: ["223.5.5.5"] };
    expect(isLegacyDefaultDnsConfig(customV1)).toBe(false);
    const customV2 = { ...LEGACY_DEFAULT_DNS_CONFIG_V2, nameserver: ["223.5.5.5"] };
    expect(isLegacyDefaultDnsConfig(customV2)).toBe(false);
    const customized = generateClashConfig({
      nodes: [node],
      userConfig: { dnsYaml: LEGACY_DEFAULT_BASE_CONFIG_YAML_V1.replace(/^  nameserver: .*$/m, "  nameserver: [223.5.5.5]") },
    });
    expect(customized.dns?.nameserver).toEqual(["223.5.5.5"]);
    expect(customized.dns?.fallback).toEqual(LEGACY_DEFAULT_DNS_CONFIG_V1.fallback);
  });

  it("adds mirrored geox-url and geo auto-update settings for geosite DNS policies unless overridden", () => {
    const legacy = generateClashConfig({ nodes: [node], userConfig: { dnsYaml: LEGACY_DEFAULT_BASE_CONFIG_YAML_V1 } });
    expect(legacy["geox-url"]).toMatchObject({
      geosite: "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat",
      asn: "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb",
    });
    expect(legacy["geodata-mode"]).toBe(true);
    expect(legacy["geo-auto-update"]).toBe(true);
    expect(legacy["geodata-loader"]).toBe("memconservative");

    const custom = generateClashConfig({
      nodes: [node],
      userConfig: {
        dnsYaml: `${DEFAULT_BASE_CONFIG_YAML}\ngeox-url:\n  geosite: https://mirror.example.com/geosite.dat`,
      },
    });
    expect(custom["geox-url"]).toEqual({ geosite: "https://mirror.example.com/geosite.dat" });

    const disabledAutoUpdate = generateClashConfig({
      nodes: [node],
      userConfig: {
        dnsYaml: DEFAULT_BASE_CONFIG_YAML.replace(/^geo-auto-update: true$/m, "geo-auto-update: false"),
      },
    });
    expect(disabledAutoUpdate["geo-auto-update"]).toBe(false);
  });

  it("migrates untouched V1 and V2 legacy editor text and keeps the port lines", () => {
    for (const baseLegacy of [LEGACY_DEFAULT_BASE_CONFIG_YAML_V1, LEGACY_DEFAULT_BASE_CONFIG_YAML_V2]) {
      const legacy = baseLegacy
        .replace(/^mixed-port: .*$/m, "mixed-port: 7899")
        .replace(/^allow-lan: .*$/m, "allow-lan: false");
      const migrated = migrateLegacyDefaultBaseConfigYaml(legacy);
      expect(migrated).toContain("mixed-port: 7899");
      expect(migrated).toContain("allow-lan: false");
      expect(migrated).toContain("https://1.1.1.1/dns-query");
      expect(migrated).toContain("direct-nameserver-follow-policy: true");
      expect(migrated).toContain("geo-auto-update: true");

      const edited = `${baseLegacy}\nipv6: true`;
      expect(migrateLegacyDefaultBaseConfigYaml(edited)).toBe(edited);
    }
  });
});

describe("rule provider download URL", () => {
  it("defaults to the jsDelivr mirror, exports presets, and migrates the old GitHub default", () => {
    expect(DEFAULT_RULE_PROVIDER_BASE_URL).toBe("https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo");
    expect(RULE_PROVIDER_BASE_URL_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(RULE_PROVIDER_BASE_URL_PRESETS[0].url).toBe(DEFAULT_RULE_PROVIDER_BASE_URL);
    expect(migrateLegacyRuleProviderBaseUrl(`${LEGACY_RULE_BASE_URL}/`)).toBe(DEFAULT_RULE_PROVIDER_BASE_URL);
    expect(migrateLegacyRuleProviderBaseUrl("https://rules.example.com")).toBe("https://rules.example.com");
    expect(migrateLegacyRuleProviderBaseUrl(undefined)).toBeUndefined();
  });

  it("generates providers from the mirror for configs saved with the old default", () => {
    const config = generateClashConfig({
      nodes: [node],
      userConfig: { dnsYaml: "", enabledGroups: MODULES, ruleProviderBaseUrl: LEGACY_RULE_BASE_URL },
    });
    const providers = config["rule-providers"] as Record<string, { url: string }>;
    expect(providers["cn-ip"].url).toBe(`${DEFAULT_RULE_PROVIDER_BASE_URL}/geoip/cn.mrs`);
    expect(providers["apple@cn"].url).toBe(`${DEFAULT_RULE_PROVIDER_BASE_URL}/geosite/apple@cn.mrs`);
  });
});

import { describe, expect, it } from "vitest";
import { DEFAULT_DOH_HOSTS } from "../generator/dns";
import { DEFAULT_ENABLE_CN_RULE_SET } from "../generator/rules";
import { SUBBOOST_TEMPLATE_CONFIG_SCHEMA } from "../templates/config-template";
import {
  DEFAULT_BASE_CONFIG_YAML,
  DEFAULT_SUBBOOST_CONFIG,
  LEGACY_DEFAULT_BASE_CONFIG_YAML_V3,
  buildDefaultBaseConfigPatch,
  buildDefaultSubBoostTemplateConfig,
  buildDefaultUserConfig,
  migrateLegacyDefaultBaseConfigYaml,
} from "./defaults";

describe("default config builders", () => {
  it("builds user config from the requested template and default runtime knobs", () => {
    const config = buildDefaultUserConfig("minimal");

    expect(config).toMatchObject({
      autoSelectStrategy: "url-test",
      testUrl: DEFAULT_SUBBOOST_CONFIG.testUrl,
      testInterval: DEFAULT_SUBBOOST_CONFIG.testInterval,
      ruleProviderBaseUrl: DEFAULT_SUBBOOST_CONFIG.ruleProviderBaseUrl,
      cnIpNoResolve: false,
      experimentalCnUseCnRuleSet: DEFAULT_ENABLE_CN_RULE_SET,
      dnsYaml: "",
      mixedPort: 7897,
      allowLan: true,
    });
    expect(config.enabledGroups).toContain("select");
    expect(config.enabledRules).toEqual(config.enabledGroups);
    expect(config.customRules).not.toBe(DEFAULT_SUBBOOST_CONFIG.customRules);
    expect(config.ruleOrder).not.toBe(DEFAULT_SUBBOOST_CONFIG.ruleOrder);
  });

  it("builds the base Clash patch with optional overrides and mirrored geox-url", () => {
    const patch = buildDefaultBaseConfigPatch({
      mixedPort: 12345,
      allowLan: false,
      ruleProviderBaseUrl: "https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/",
    });

    expect(patch).toMatchObject({
      "mixed-port": 12345,
      "allow-lan": false,
      mode: "rule",
      "log-level": "info",
      hosts: DEFAULT_DOH_HOSTS,
      profile: {
        "store-selected": true,
        "store-fake-ip": true,
      },
      sniffer: {
        enable: true,
        "force-dns-mapping": true,
        "parse-pure-ip": true,
        "skip-domain": ["Mijia Cloud", "+.push.apple.com"],
      },
      "geo-auto-update": true,
      "geodata-loader": "memconservative",
      "geo-update-interval": 24,
      "geox-url": {
        geoip: "https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geoip.dat",
        geosite: "https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat",
        mmdb: "https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/country.mmdb",
        asn: "https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb",
      },
    });
    expect(patch).not.toHaveProperty("geodata-mode");
    expect(patch.hosts?.["dns.cloudflare.com"]).not.toBe(DEFAULT_DOH_HOSTS["dns.cloudflare.com"]);
    expect(patch.dns?.enable).toBe(true);
    expect(patch.dns?.["use-hosts"]).toBe(true);

    const defaultPatch = buildDefaultBaseConfigPatch();
    expect(defaultPatch).toMatchObject({
      "mixed-port": DEFAULT_SUBBOOST_CONFIG.mixedPort,
      "allow-lan": DEFAULT_SUBBOOST_CONFIG.allowLan,
      "geox-url": {
        geosite: "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat",
      },
    });
    expect(defaultPatch).not.toHaveProperty("geodata-mode");
  });

  it("builds the full SubBoost template config with empty user customization fields", () => {
    const config = buildDefaultSubBoostTemplateConfig("full");

    expect(config).toMatchObject({
      schema: SUBBOOST_TEMPLATE_CONFIG_SCHEMA,
      template: "full",
      hiddenProxyGroups: [],
      customProxyGroups: [],
      proxyGroupAdvanced: {},
      proxyGroupAdvancedModeEnabled: false,
      customRuleSets: [],
      builtinRuleEdits: {},
      customRules: [],
      ruleOrder: [],
      dialerProxyGroups: [],
      proxyGroupNameOverrides: {},
      mixedPort: DEFAULT_SUBBOOST_CONFIG.mixedPort,
      allowLan: DEFAULT_SUBBOOST_CONFIG.allowLan,
      testUrl: DEFAULT_SUBBOOST_CONFIG.testUrl,
      testInterval: DEFAULT_SUBBOOST_CONFIG.testInterval,
      ruleProviderBaseUrl: DEFAULT_SUBBOOST_CONFIG.ruleProviderBaseUrl,
    });
    expect(config.enabledProxyGroups.length).toBeGreaterThan(0);
  });

  it("keeps the default YAML example aligned with important base defaults", () => {
    expect(DEFAULT_BASE_CONFIG_YAML).toContain(`mixed-port: ${DEFAULT_SUBBOOST_CONFIG.mixedPort}`);
    expect(DEFAULT_BASE_CONFIG_YAML).toContain(`allow-lan: ${DEFAULT_SUBBOOST_CONFIG.allowLan}`);
    expect(DEFAULT_BASE_CONFIG_YAML).toContain('hosts:\n  "dns.cloudflare.com": [1.1.1.1, 1.0.0.1]\n  "dns.google": [8.8.8.8, 8.8.4.4]');
    expect(DEFAULT_BASE_CONFIG_YAML.indexOf("hosts:")).toBeLessThan(DEFAULT_BASE_CONFIG_YAML.indexOf("dns:"));
    expect(DEFAULT_BASE_CONFIG_YAML).toContain("  use-hosts: true\n  use-system-hosts: true");
    expect(DEFAULT_BASE_CONFIG_YAML).toContain('nameserver: ["https://dns.cloudflare.com/dns-query", "https://dns.google/dns-query"]');
    expect(DEFAULT_BASE_CONFIG_YAML).toContain("sniffer:");
    expect(DEFAULT_BASE_CONFIG_YAML).toContain("QUIC: {ports: [443, 8443]}");
    expect(DEFAULT_BASE_CONFIG_YAML).toContain('skip-domain: ["Mijia Cloud", "+.push.apple.com"]');
    expect(DEFAULT_BASE_CONFIG_YAML).toContain("geo-auto-update: true");
    expect(DEFAULT_BASE_CONFIG_YAML).not.toContain("geodata-mode:");

    const portlessLegacy = LEGACY_DEFAULT_BASE_CONFIG_YAML_V3
      .replace(/^mixed-port: .*$/m, "")
      .replace(/^allow-lan: .*$/m, "");
    expect(migrateLegacyDefaultBaseConfigYaml(portlessLegacy)).toBe(DEFAULT_BASE_CONFIG_YAML);
  });
});

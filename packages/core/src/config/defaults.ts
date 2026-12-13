import { DEFAULT_CN_DNS_POLICY_KEY, DEFAULT_DNS_CONFIG, DEFAULT_DOH_HOSTS } from "@subboost/core/generator/dns";
import { DEFAULT_ENABLE_CN_RULE_SET } from "@subboost/core/generator/rules";
import {
  DEFAULT_RULE_PROVIDER_BASE_URL,
  buildGeoxUrlsFromRuleProviderBaseUrl,
} from "@subboost/core/rules/metadata";
import { TEMPLATES } from "@subboost/core/templates";
import { SUBBOOST_TEMPLATE_CONFIG_SCHEMA } from "@subboost/core/templates/config-template";
import type { ClashConfig, TemplateType, UserConfig } from "@subboost/core/types/config";
import type { SubBoostTemplateConfig } from "@subboost/core/types/template-config";

export const DEFAULT_SUBBOOST_CONFIG = {
  autoSelectStrategy: "url-test",
  testUrl: "https://www.gstatic.com/generate_204",
  testInterval: 300,
  sharedHealthChecks: false,
  ruleProviderBaseUrl: DEFAULT_RULE_PROVIDER_BASE_URL,
  customRules: [],
  ruleOrder: [],
  cnIpNoResolve: false,
  experimentalCnUseCnRuleSet: DEFAULT_ENABLE_CN_RULE_SET,
  dnsYaml: "",
  mixedPort: 7897,
  allowLan: true,
} as const satisfies Omit<UserConfig, "enabledGroups" | "enabledRules">;

export function buildDefaultUserConfig(template: TemplateType): UserConfig {
  const templateConfig = TEMPLATES[template];
  return {
    enabledGroups: templateConfig.groups,
    enabledRules: templateConfig.rules,
    autoSelectStrategy: DEFAULT_SUBBOOST_CONFIG.autoSelectStrategy,
    testUrl: DEFAULT_SUBBOOST_CONFIG.testUrl,
    testInterval: DEFAULT_SUBBOOST_CONFIG.testInterval,
    sharedHealthChecks: DEFAULT_SUBBOOST_CONFIG.sharedHealthChecks,
    ruleProviderBaseUrl: DEFAULT_SUBBOOST_CONFIG.ruleProviderBaseUrl,
    customRules: [...DEFAULT_SUBBOOST_CONFIG.customRules],
    ruleOrder: [...DEFAULT_SUBBOOST_CONFIG.ruleOrder],
    cnIpNoResolve: DEFAULT_SUBBOOST_CONFIG.cnIpNoResolve,
    experimentalCnUseCnRuleSet: DEFAULT_SUBBOOST_CONFIG.experimentalCnUseCnRuleSet,
    dnsYaml: DEFAULT_SUBBOOST_CONFIG.dnsYaml,
    mixedPort: DEFAULT_SUBBOOST_CONFIG.mixedPort,
    allowLan: DEFAULT_SUBBOOST_CONFIG.allowLan,
  };
}

export function buildDefaultBaseConfigPatch(options: {
  mixedPort?: number;
  allowLan?: boolean;
  ruleProviderBaseUrl?: string;
} = {}): ClashConfig {
  return {
    "mixed-port": options.mixedPort ?? DEFAULT_SUBBOOST_CONFIG.mixedPort,
    "allow-lan": options.allowLan ?? DEFAULT_SUBBOOST_CONFIG.allowLan,
    mode: "rule",
    "log-level": "info",
    "unified-delay": true,
    "tcp-concurrent": true,
    "find-process-mode": "strict",
    hosts: {
      "dns.cloudflare.com": [...DEFAULT_DOH_HOSTS["dns.cloudflare.com"]],
      "dns.google": [...DEFAULT_DOH_HOSTS["dns.google"]],
    },
    dns: DEFAULT_DNS_CONFIG,
    profile: {
      "store-selected": true,
      "store-fake-ip": true,
    },
    sniffer: {
      enable: true,
      "force-dns-mapping": true,
      "parse-pure-ip": true,
      sniff: {
        TLS: { ports: [443, 8443] },
        HTTP: { ports: [80, "8080-8880"], "override-destination": true },
        QUIC: { ports: [443, 8443] },
      },
      "skip-domain": ["Mijia Cloud", "+.push.apple.com"],
    },
    "geo-auto-update": true,
    "geodata-loader": "memconservative",
    "geo-update-interval": 24,
    "geox-url": buildGeoxUrlsFromRuleProviderBaseUrl(options.ruleProviderBaseUrl),
  };
}

export function buildDefaultSubBoostTemplateConfig(type: TemplateType): SubBoostTemplateConfig {
  const template = TEMPLATES[type];
  return {
    schema: SUBBOOST_TEMPLATE_CONFIG_SCHEMA,
    template: type,
    enabledProxyGroups: template.groups,
    hiddenProxyGroups: [],
    customProxyGroups: [],
    proxyGroupAdvanced: {},
    proxyGroupAdvancedModeEnabled: false,
    customRuleSets: [],
    builtinRuleEdits: {},
    customRules: [],
    ruleOrder: [],
    cnIpNoResolve: DEFAULT_SUBBOOST_CONFIG.cnIpNoResolve,
    experimentalCnUseCnRuleSet: DEFAULT_SUBBOOST_CONFIG.experimentalCnUseCnRuleSet,
    dialerProxyGroups: [],
    proxyGroupNameOverrides: {},
    dnsYaml: DEFAULT_SUBBOOST_CONFIG.dnsYaml,
    mixedPort: DEFAULT_SUBBOOST_CONFIG.mixedPort,
    allowLan: DEFAULT_SUBBOOST_CONFIG.allowLan,
    testUrl: DEFAULT_SUBBOOST_CONFIG.testUrl,
    testInterval: DEFAULT_SUBBOOST_CONFIG.testInterval,
    ruleProviderBaseUrl: DEFAULT_SUBBOOST_CONFIG.ruleProviderBaseUrl,
    sharedHealthChecks: DEFAULT_SUBBOOST_CONFIG.sharedHealthChecks,
  };
}

export const DEFAULT_BASE_CONFIG_YAML = `# 基础配置
mixed-port: ${DEFAULT_SUBBOOST_CONFIG.mixedPort}
allow-lan: ${DEFAULT_SUBBOOST_CONFIG.allowLan}
mode: rule
log-level: info
unified-delay: true
tcp-concurrent: true
find-process-mode: strict

hosts:
  "dns.cloudflare.com": [1.1.1.1, 1.0.0.1]
  "dns.google": [8.8.8.8, 8.8.4.4]

# DNS 配置：私有域走系统 DNS，国内域名只问国内 DoH；其余域名经代理问海外 DoH（通过静态 hosts 引导 IP），防污染、防泄露
dns:
  enable: true
  listen: "127.0.0.1:5335"
  cache-algorithm: arc
  use-hosts: true
  use-system-hosts: true
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  respect-rules: true
  default-nameserver: [223.5.5.5, 119.29.29.29]
  proxy-server-nameserver: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  direct-nameserver: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  direct-nameserver-follow-policy: true
  nameserver-policy:
    "geosite:private": ["system"]
    "${DEFAULT_CN_DNS_POLICY_KEY}": ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  nameserver: ["https://dns.cloudflare.com/dns-query", "https://dns.google/dns-query"]
  fake-ip-filter: ["geosite:private", "geosite:connectivity-check", "*.lan", "*.local", "*.localdomain", "*.home.arpa", "+.msftconnecttest.com", "+.msftncsi.com", "stun.*.*.*", "stun.*.*", "time.*.com", "time.*.gov", "time.*.edu.cn", "time.*.apple.com", "ntp.*.com", "*.ntp.org.cn", "+.pool.ntp.org", time1.cloud.tencent.com, music.163.com, "*.music.163.com", "*.126.net", songsearch.kugou.com, trackercdn.kugou.com, "*.kuwo.cn", y.qq.com, "*.y.qq.com", "*.music.tc.qq.com", "*.qqmusic.qq.com", "*.music.migu.cn", music.migu.cn, localhost.ptlogin2.qq.com, "*.*.*.srv.nintendo.net", "*.*.stun.playstation.net", "xbox.*.*.microsoft.com", "*.ipv6.microsoft.com", "*.*.xboxlive.com", speedtest.cros.wr.pvp.net]
  # nameserver-policy 可继续追加，例如：
  #   "rule-set:company": ["172.16.0.53", "172.16.0.54"]
  #   "+.home.arpa": ["192.168.1.1"]

# 配置文件管理
profile:
  store-selected: true
  store-fake-ip: true

# 域名/流量嗅探
sniffer:
  enable: true
  force-dns-mapping: true
  parse-pure-ip: true
  sniff:
    TLS: {ports: [443, 8443]}
    HTTP: {ports: [80, 8080-8880], override-destination: true}
    QUIC: {ports: [443, 8443]}
  skip-domain: ["Mijia Cloud", "+.push.apple.com"]

# Geo 数据自动更新
geo-auto-update: true
geodata-loader: memconservative
geo-update-interval: 24`;

export const LEGACY_DEFAULT_BASE_CONFIG_YAML_V3 = `# 基础配置
mixed-port: ${DEFAULT_SUBBOOST_CONFIG.mixedPort}
allow-lan: ${DEFAULT_SUBBOOST_CONFIG.allowLan}
mode: rule
log-level: info
unified-delay: true
tcp-concurrent: true
find-process-mode: strict

# DNS 配置：私有域走系统 DNS，国内域名只问国内 DoH；其余域名经代理问纯 IP 海外 DoH，防污染、防泄露
dns:
  enable: true
  listen: "127.0.0.1:5335"
  cache-algorithm: arc
  use-system-hosts: true
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  respect-rules: true
  default-nameserver: [223.5.5.5, 119.29.29.29]
  proxy-server-nameserver: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  direct-nameserver: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  direct-nameserver-follow-policy: true
  nameserver-policy:
    "geosite:private": ["system"]
    "geosite:geolocation-cn,cn,apple@cn,microsoft@cn,google@cn,steam@cn,category-games@cn,amazon@cn": ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  nameserver: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query"]
  fake-ip-filter: ["geosite:private", "geosite:connectivity-check", "*.lan", "*.local", "*.localdomain", "*.home.arpa", "+.msftconnecttest.com", "+.msftncsi.com", "stun.*.*.*", "stun.*.*", "time.*.com", "time.*.gov", "time.*.edu.cn", "time.*.apple.com", "ntp.*.com", "*.ntp.org.cn", "+.pool.ntp.org", time1.cloud.tencent.com, music.163.com, "*.music.163.com", "*.126.net", songsearch.kugou.com, trackercdn.kugou.com, "*.kuwo.cn", y.qq.com, "*.y.qq.com", "*.music.tc.qq.com", "*.qqmusic.qq.com", "*.music.migu.cn", music.migu.cn, localhost.ptlogin2.qq.com, "*.*.*.srv.nintendo.net", "*.*.stun.playstation.net", "xbox.*.*.microsoft.com", "*.ipv6.microsoft.com", "*.*.xboxlive.com", speedtest.cros.wr.pvp.net]
  # nameserver-policy 可继续追加，例如：
  #   "rule-set:company": ["172.16.0.53", "172.16.0.54"]
  #   "+.home.arpa": ["192.168.1.1"]

# 配置文件管理
profile:
  store-selected: true
  store-fake-ip: true

# 域名/流量嗅探
sniffer:
  enable: true
  force-dns-mapping: true
  parse-pure-ip: true
  sniff:
    TLS: {ports: [443, 8443]}
    HTTP: {ports: [80, 8080-8880], override-destination: true}
    QUIC: {ports: [443, 8443]}
  skip-domain: ["Mijia Cloud", "+.push.apple.com"]

# Geo 数据自动更新
geodata-mode: true
geo-auto-update: true
geodata-loader: memconservative
geo-update-interval: 24`;

export const LEGACY_DEFAULT_BASE_CONFIG_YAML_V2 = `# 基础配置
mixed-port: ${DEFAULT_SUBBOOST_CONFIG.mixedPort}
allow-lan: ${DEFAULT_SUBBOOST_CONFIG.allowLan}
mode: rule
log-level: info
unified-delay: true
tcp-concurrent: true
find-process-mode: strict

# DNS 配置：国内域名只问国内 DoH；其余域名按分流规则经代理问海外 DoH，防止 DNS 泄露
dns:
  enable: true
  listen: "127.0.0.1:5335"
  use-system-hosts: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  respect-rules: true
  default-nameserver: [223.5.5.5, 119.29.29.29]
  proxy-server-nameserver: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  direct-nameserver: ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  nameserver-policy:
    "geosite:private,cn": ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"]
  nameserver: ["https://dns.cloudflare.com/dns-query", "https://dns.google/dns-query"]
  fake-ip-filter: ["geosite:private", "*.lan", "stun.*.*.*", "stun.*.*", time.windows.com, time.nist.gov, time.apple.com, time.asia.apple.com, "*.ntp.org.cn", "*.openwrt.pool.ntp.org", time1.cloud.tencent.com, time.ustc.edu.cn, pool.ntp.org, ntp.ubuntu.com, ntp.aliyun.com, ntp1.aliyun.com, ntp2.aliyun.com, ntp3.aliyun.com, ntp4.aliyun.com, ntp5.aliyun.com, ntp6.aliyun.com, ntp7.aliyun.com, time1.aliyun.com, time2.aliyun.com, time3.aliyun.com, time4.aliyun.com, time5.aliyun.com, time6.aliyun.com, time7.aliyun.com, "*.time.edu.cn", time1.apple.com, time2.apple.com, time3.apple.com, time4.apple.com, time5.apple.com, time6.apple.com, time7.apple.com, time1.google.com, time2.google.com, time3.google.com, time4.google.com, music.163.com, "*.music.163.com", "*.126.net", musicapi.taihe.com, music.taihe.com, songsearch.kugou.com, trackercdn.kugou.com, "*.kuwo.cn", api-jooxtt.sanook.com, api.joox.com, joox.com, y.qq.com, "*.y.qq.com", streamoc.music.tc.qq.com, mobileoc.music.tc.qq.com, isure.stream.qqmusic.qq.com, dl.stream.qqmusic.qq.com, aqqmusic.tc.qq.com, amobile.music.tc.qq.com, "*.xiami.com", "*.music.migu.cn", music.migu.cn, "*.msftconnecttest.com", "*.msftncsi.com", localhost.ptlogin2.qq.com, "*.*.*.srv.nintendo.net", "*.*.stun.playstation.net", "xbox.*.*.microsoft.com", "*.ipv6.microsoft.com", "*.*.xboxlive.com", speedtest.cros.wr.pvp.net]
  # nameserver-policy 可继续追加，例如：
  #   "rule-set:company": ["172.16.0.53", "172.16.0.54"]
  #   "+.home.arpa": ["192.168.1.1"]

# 配置文件管理
profile:
  store-selected: true
  store-fake-ip: false

# 域名/流量嗅探
sniffer:
  enable: true
  parse-pure-ip: true
  sniff:
    TLS: {ports: [443, 8443]}
    HTTP: {ports: [80, 8080-8880], override-destination: true}
    QUIC: {ports: [443, 8443]}`;

export const LEGACY_DEFAULT_BASE_CONFIG_YAML_V1 = `# 基础配置
mixed-port: ${DEFAULT_SUBBOOST_CONFIG.mixedPort}
allow-lan: ${DEFAULT_SUBBOOST_CONFIG.allowLan}
mode: rule
log-level: info
unified-delay: true
tcp-concurrent: true
find-process-mode: strict

# DNS 配置
dns:
  enable: true
  listen: "127.0.0.1:5335"
  use-system-hosts: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  default-nameserver: [180.76.76.76, 182.254.118.118, 8.8.8.8, 180.184.2.2]
  nameserver: [180.76.76.76, 119.29.29.29, 180.184.1.1, 223.5.5.5, 8.8.8.8, "https://223.6.6.6/dns-query#h3=true", "https://dns.alidns.com/dns-query", "https://cloudflare-dns.com/dns-query", "https://doh.pub/dns-query"]
  fallback: ["https://dns.quad9.net/dns-query", "https://dns.alidns.com/dns-query", "https://doh.pub/dns-query", "https://public.dns.iij.jp/dns-query", "https://101.101.101.101/dns-query", "https://208.67.220.220/dns-query", "tls://8.8.4.4", "tls://1.0.0.1:853", "https://cloudflare-dns.com/dns-query", "https://dns.google/dns-query"]
  fallback-filter: {geoip: true, ipcidr: [240.0.0.0/4, 0.0.0.0/32, 127.0.0.1/32], domain: ["+.google.com", "+.facebook.com", "+.twitter.com", "+.youtube.com", "+.xn--ngstr-lra8j.com", "+.google.cn", "+.googleapis.cn", "+.googleapis.com", "+.gvt1.com"]}
  fake-ip-filter: ["*.lan", "stun.*.*.*", "stun.*.*", time.windows.com, time.nist.gov, time.apple.com, time.asia.apple.com, "*.ntp.org.cn", "*.openwrt.pool.ntp.org", time1.cloud.tencent.com, time.ustc.edu.cn, pool.ntp.org, ntp.ubuntu.com, ntp.aliyun.com, ntp1.aliyun.com, ntp2.aliyun.com, ntp3.aliyun.com, ntp4.aliyun.com, ntp5.aliyun.com, ntp6.aliyun.com, ntp7.aliyun.com, time1.aliyun.com, time2.aliyun.com, time3.aliyun.com, time4.aliyun.com, time5.aliyun.com, time6.aliyun.com, time7.aliyun.com, "*.time.edu.cn", time1.apple.com, time2.apple.com, time3.apple.com, time4.apple.com, time5.apple.com, time6.apple.com, time7.apple.com, time1.google.com, time2.google.com, time3.google.com, time4.google.com, music.163.com, "*.music.163.com", "*.126.net", musicapi.taihe.com, music.taihe.com, songsearch.kugou.com, trackercdn.kugou.com, "*.kuwo.cn", api-jooxtt.sanook.com, api.joox.com, joox.com, y.qq.com, "*.y.qq.com", streamoc.music.tc.qq.com, mobileoc.music.tc.qq.com, isure.stream.qqmusic.qq.com, dl.stream.qqmusic.qq.com, aqqmusic.tc.qq.com, amobile.music.tc.qq.com, "*.xiami.com", "*.music.migu.cn", music.migu.cn, "*.msftconnecttest.com", "*.msftncsi.com", localhost.ptlogin2.qq.com, "*.*.*.srv.nintendo.net", "*.*.stun.playstation.net", "xbox.*.*.microsoft.com", "*.ipv6.microsoft.com", "*.*.xboxlive.com", speedtest.cros.wr.pvp.net]
  # nameserver-policy 示例（full）
  # nameserver-policy:
  #   "rule-set:company": ["172.16.0.53", "172.16.0.54"]
  #   "geosite:cn": ["223.5.5.5", "119.29.29.29"]
  #   "+.home.arpa": ["192.168.1.1"]
  #   "+.example.com": ["https://dns.quad9.net/dns-query", "tls://1.1.1.1:853"]

# 配置文件管理
profile:
  store-selected: true
  store-fake-ip: false

# 域名/流量嗅探
sniffer:
  enable: true
  parse-pure-ip: true
  sniff:
    TLS: {ports: [443, 8443]}
    HTTP: {ports: [80, 8080-8880], override-destination: true}
    QUIC: {ports: [443, 8443]}`;

const BASE_PORT_LINE = /^mixed-port: .*$/m;
const BASE_ALLOW_LAN_LINE = /^allow-lan: .*$/m;

function stripBasePortLines(yaml: string): string {
  return yaml.replace(BASE_PORT_LINE, "").replace(BASE_ALLOW_LAN_LINE, "").trim();
}

const LEGACY_DEFAULT_BASE_CONFIG_YAMLS = [
  LEGACY_DEFAULT_BASE_CONFIG_YAML_V1,
  LEGACY_DEFAULT_BASE_CONFIG_YAML_V2,
  LEGACY_DEFAULT_BASE_CONFIG_YAML_V3,
];

export function migrateLegacyDefaultBaseConfigYaml(yaml: string): string {
  const normalized = stripBasePortLines(yaml);
  if (!LEGACY_DEFAULT_BASE_CONFIG_YAMLS.some((legacy) => stripBasePortLines(legacy) === normalized)) {
    return yaml;
  }
  const port = yaml.match(BASE_PORT_LINE)?.[0];
  const allowLan = yaml.match(BASE_ALLOW_LAN_LINE)?.[0];
  let next = DEFAULT_BASE_CONFIG_YAML;
  if (port) next = next.replace(BASE_PORT_LINE, port);
  if (allowLan) next = next.replace(BASE_ALLOW_LAN_LINE, allowLan);
  return next;
}

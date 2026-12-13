import type { DNSConfig } from "@subboost/core/types/config";
import { PROXY_GROUP_MODULES } from "./proxy-group-modules";

const CN_DOH_NAMESERVERS = ["https://dns.alidns.com/dns-query", "https://doh.pub/dns-query"];
/** 海外 DoH 域名静态 hosts 映射：配合 use-hosts: true 跳过国内 default-nameserver 引导解析，同时保留正规域名 TLS SNI */
export const DEFAULT_DOH_HOSTS: Record<string, string[]> = {
  "dns.cloudflare.com": ["1.1.1.1", "1.0.0.1"],
  "dns.google": ["8.8.8.8", "8.8.4.4"],
};
const GLOBAL_DOH_NAMESERVERS = ["https://dns.cloudflare.com/dns-query", "https://dns.google/dns-query"];
const CN_DOMAIN_RULE_IDS = PROXY_GROUP_MODULES
  .filter((module) => module.id === "cn")
  .flatMap((module) => module.rules)
  .filter((rule) => rule.behavior === "domain")
  .map((rule) => (rule.id === "geolocation-cn" ? "geolocation-cn,cn" : rule.id));
export const DEFAULT_CN_DNS_POLICY_KEY = `geosite:${CN_DOMAIN_RULE_IDS.join(",")}`;

const DEFAULT_FAKE_IP_FILTER = [
  "geosite:private",
  "geosite:connectivity-check",
  "*.lan",
  "*.local",
  "*.localdomain",
  "*.home.arpa",
  "+.msftconnecttest.com",
  "+.msftncsi.com",
  "stun.*.*.*",
  "stun.*.*",
  "time.*.com",
  "time.*.gov",
  "time.*.edu.cn",
  "time.*.apple.com",
  "ntp.*.com",
  "*.ntp.org.cn",
  "+.pool.ntp.org",
  "time1.cloud.tencent.com",
  "music.163.com",
  "*.music.163.com",
  "*.126.net",
  "songsearch.kugou.com",
  "trackercdn.kugou.com",
  "*.kuwo.cn",
  "y.qq.com",
  "*.y.qq.com",
  "*.music.tc.qq.com",
  "*.qqmusic.qq.com",
  "*.music.migu.cn",
  "music.migu.cn",
  "localhost.ptlogin2.qq.com",
  "*.*.*.srv.nintendo.net",
  "*.*.stun.playstation.net",
  "xbox.*.*.microsoft.com",
  "*.ipv6.microsoft.com",
  "*.*.xboxlive.com",
  "speedtest.cros.wr.pvp.net",
];

export const DEFAULT_DNS_CONFIG: DNSConfig = {
  enable: true,
  listen: "127.0.0.1:5335",
  "cache-algorithm": "arc",
  "use-hosts": true,
  "use-system-hosts": true,
  "enhanced-mode": "fake-ip",
  "fake-ip-range": "198.18.0.1/16",
  "respect-rules": true,
  "default-nameserver": ["223.5.5.5", "119.29.29.29"],
  "proxy-server-nameserver": [...CN_DOH_NAMESERVERS],
  "direct-nameserver": [...CN_DOH_NAMESERVERS],
  "direct-nameserver-follow-policy": true,
  "nameserver-policy": {
    "geosite:private": ["system"],
    [DEFAULT_CN_DNS_POLICY_KEY]: [...CN_DOH_NAMESERVERS],
  },
  nameserver: [...GLOBAL_DOH_NAMESERVERS],
  "fake-ip-filter": [...DEFAULT_FAKE_IP_FILTER],
};

export const LEGACY_DEFAULT_DNS_CONFIG_V3: DNSConfig = {
  enable: true,
  listen: "127.0.0.1:5335",
  "cache-algorithm": "arc",
  "use-system-hosts": true,
  "enhanced-mode": "fake-ip",
  "fake-ip-range": "198.18.0.1/16",
  "respect-rules": true,
  "default-nameserver": ["223.5.5.5", "119.29.29.29"],
  "proxy-server-nameserver": [...CN_DOH_NAMESERVERS],
  "direct-nameserver": [...CN_DOH_NAMESERVERS],
  "direct-nameserver-follow-policy": true,
  "nameserver-policy": {
    "geosite:private": ["system"],
    "geosite:geolocation-cn,cn,apple@cn,microsoft@cn,google@cn,steam@cn,category-games@cn,amazon@cn": [
      ...CN_DOH_NAMESERVERS,
    ],
  },
  nameserver: ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query"],
  "fake-ip-filter": [...DEFAULT_FAKE_IP_FILTER],
};

export const LEGACY_DEFAULT_DNS_CONFIG_V2: DNSConfig = {
  enable: true,
  listen: "127.0.0.1:5335",
  "enhanced-mode": "fake-ip",
  "fake-ip-range": "198.18.0.1/16",
  "use-system-hosts": false,
  "respect-rules": true,
  "default-nameserver": ["223.5.5.5", "119.29.29.29"],
  "proxy-server-nameserver": [...CN_DOH_NAMESERVERS],
  "direct-nameserver": [...CN_DOH_NAMESERVERS],
  "nameserver-policy": {
    "geosite:private,cn": [...CN_DOH_NAMESERVERS],
  },
  nameserver: ["https://dns.cloudflare.com/dns-query", "https://dns.google/dns-query"],
  "fake-ip-filter": [
    "geosite:private",
    "*.lan",
    "stun.*.*.*",
    "stun.*.*",
    "time.windows.com",
    "time.nist.gov",
    "time.apple.com",
    "time.asia.apple.com",
    "*.ntp.org.cn",
    "*.openwrt.pool.ntp.org",
    "time1.cloud.tencent.com",
    "time.ustc.edu.cn",
    "pool.ntp.org",
    "ntp.ubuntu.com",
    "ntp.aliyun.com",
    "ntp1.aliyun.com",
    "ntp2.aliyun.com",
    "ntp3.aliyun.com",
    "ntp4.aliyun.com",
    "ntp5.aliyun.com",
    "ntp6.aliyun.com",
    "ntp7.aliyun.com",
    "time1.aliyun.com",
    "time2.aliyun.com",
    "time3.aliyun.com",
    "time4.aliyun.com",
    "time5.aliyun.com",
    "time6.aliyun.com",
    "time7.aliyun.com",
    "*.time.edu.cn",
    "time1.apple.com",
    "time2.apple.com",
    "time3.apple.com",
    "time4.apple.com",
    "time5.apple.com",
    "time6.apple.com",
    "time7.apple.com",
    "time1.google.com",
    "time2.google.com",
    "time3.google.com",
    "time4.google.com",
    "music.163.com",
    "*.music.163.com",
    "*.126.net",
    "musicapi.taihe.com",
    "music.taihe.com",
    "songsearch.kugou.com",
    "trackercdn.kugou.com",
    "*.kuwo.cn",
    "api-jooxtt.sanook.com",
    "api.joox.com",
    "joox.com",
    "y.qq.com",
    "*.y.qq.com",
    "streamoc.music.tc.qq.com",
    "mobileoc.music.tc.qq.com",
    "isure.stream.qqmusic.qq.com",
    "dl.stream.qqmusic.qq.com",
    "aqqmusic.tc.qq.com",
    "amobile.music.tc.qq.com",
    "*.xiami.com",
    "*.music.migu.cn",
    "music.migu.cn",
    "*.msftconnecttest.com",
    "*.msftncsi.com",
    "localhost.ptlogin2.qq.com",
    "*.*.*.srv.nintendo.net",
    "*.*.stun.playstation.net",
    "xbox.*.*.microsoft.com",
    "*.ipv6.microsoft.com",
    "*.*.xboxlive.com",
    "speedtest.cros.wr.pvp.net",
  ],
};

/**
 * 2.12 之前的默认 DNS（国内外 DNS 混用 + fallback）。
 * 仅用于识别"从未改动过默认 DNS"的已保存配置，并迁移到 DEFAULT_DNS_CONFIG。
 */
export const LEGACY_DEFAULT_DNS_CONFIG_V1: DNSConfig = {
  enable: true,
  listen: "127.0.0.1:5335",
  "enhanced-mode": "fake-ip",
  "fake-ip-range": "198.18.0.1/16",
  "use-system-hosts": false,
  "default-nameserver": [
    "180.76.76.76",
    "182.254.118.118",
    "8.8.8.8",
    "180.184.2.2",
  ],
  nameserver: [
    "180.76.76.76",
    "119.29.29.29",
    "180.184.1.1",
    "223.5.5.5",
    "8.8.8.8",
    "https://223.6.6.6/dns-query#h3=true",
    "https://dns.alidns.com/dns-query",
    "https://cloudflare-dns.com/dns-query",
    "https://doh.pub/dns-query",
  ],
  fallback: [
    "https://dns.quad9.net/dns-query",
    "https://dns.alidns.com/dns-query",
    "https://doh.pub/dns-query",
    "https://public.dns.iij.jp/dns-query",
    "https://101.101.101.101/dns-query",
    "https://208.67.220.220/dns-query",
    "tls://8.8.4.4",
    "tls://1.0.0.1:853",
    "https://cloudflare-dns.com/dns-query",
    "https://dns.google/dns-query",
  ],
  "fallback-filter": {
    geoip: true,
    ipcidr: ["240.0.0.0/4", "0.0.0.0/32", "127.0.0.1/32"],
    domain: [
      "+.google.com",
      "+.facebook.com",
      "+.twitter.com",
      "+.youtube.com",
      "+.xn--ngstr-lra8j.com",
      "+.google.cn",
      "+.googleapis.cn",
      "+.googleapis.com",
      "+.gvt1.com",
    ],
  },
  "fake-ip-filter": [
    "*.lan",
    "stun.*.*.*",
    "stun.*.*",
    "time.windows.com",
    "time.nist.gov",
    "time.apple.com",
    "time.asia.apple.com",
    "*.ntp.org.cn",
    "*.openwrt.pool.ntp.org",
    "time1.cloud.tencent.com",
    "time.ustc.edu.cn",
    "pool.ntp.org",
    "ntp.ubuntu.com",
    "ntp.aliyun.com",
    "ntp1.aliyun.com",
    "ntp2.aliyun.com",
    "ntp3.aliyun.com",
    "ntp4.aliyun.com",
    "ntp5.aliyun.com",
    "ntp6.aliyun.com",
    "ntp7.aliyun.com",
    "time1.aliyun.com",
    "time2.aliyun.com",
    "time3.aliyun.com",
    "time4.aliyun.com",
    "time5.aliyun.com",
    "time6.aliyun.com",
    "time7.aliyun.com",
    "*.time.edu.cn",
    "time1.apple.com",
    "time2.apple.com",
    "time3.apple.com",
    "time4.apple.com",
    "time5.apple.com",
    "time6.apple.com",
    "time7.apple.com",
    "time1.google.com",
    "time2.google.com",
    "time3.google.com",
    "time4.google.com",
    "music.163.com",
    "*.music.163.com",
    "*.126.net",
    "musicapi.taihe.com",
    "music.taihe.com",
    "songsearch.kugou.com",
    "trackercdn.kugou.com",
    "*.kuwo.cn",
    "api-jooxtt.sanook.com",
    "api.joox.com",
    "joox.com",
    "y.qq.com",
    "*.y.qq.com",
    "streamoc.music.tc.qq.com",
    "mobileoc.music.tc.qq.com",
    "isure.stream.qqmusic.qq.com",
    "dl.stream.qqmusic.qq.com",
    "aqqmusic.tc.qq.com",
    "amobile.music.tc.qq.com",
    "*.xiami.com",
    "*.music.migu.cn",
    "music.migu.cn",
    "*.msftconnecttest.com",
    "*.msftncsi.com",
    "localhost.ptlogin2.qq.com",
    "*.*.*.srv.nintendo.net",
    "*.*.stun.playstation.net",
    "xbox.*.*.microsoft.com",
    "*.ipv6.microsoft.com",
    "*.*.xboxlive.com",
    "speedtest.cros.wr.pvp.net",
  ],
};

function isSameJsonValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => isSameJsonValue(item, right[index]))
    );
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const leftKeys = Object.keys(left);
    const rightRecord = right as Record<string, unknown>;
    return (
      leftKeys.length === Object.keys(rightRecord).length &&
      leftKeys.every((key) => key in rightRecord && isSameJsonValue((left as Record<string, unknown>)[key], rightRecord[key]))
    );
  }
  return left === right;
}

const LEGACY_DEFAULT_DNS_CONFIGS: readonly DNSConfig[] = [
  LEGACY_DEFAULT_DNS_CONFIG_V1,
  LEGACY_DEFAULT_DNS_CONFIG_V2,
  LEGACY_DEFAULT_DNS_CONFIG_V3,
];

export function isLegacyDefaultDnsConfig(dns: unknown): boolean {
  return LEGACY_DEFAULT_DNS_CONFIGS.some((legacy) => isSameJsonValue(dns, legacy));
}

# SubBoost v2.17.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.11.0 的分支版本。

## 中文

### 默认 DNS、嗅探与 Geo 配置优化

- **防引导 DNS 污染**：默认海外 `nameserver` 改为纯 IP 形态 DoH（`https://1.1.1.1/dns-query`、`https://8.8.8.8/dns-query`），不再经由国内 `default-nameserver` 解析海外 DoH 域名。
- **内网与国内策略对齐**：`nameserver-policy` 将 `geosite:private` 拆分至 `system`，并将国内策略扩展覆盖 `geolocation-cn`、`cn` 及 Apple / 微软 / 谷歌 / Steam / 游戏 / 亚马逊 `@cn` 专属域名；默认开启 `direct-nameserver-follow-policy: true`，用户按注释追加的内网 DNS 策略可直接在直连出站生效。
- **基础体验增强**：默认开启 `cache-algorithm: arc`、`use-system-hosts: true`、`profile.store-fake-ip: true`，补齐 Web 端默认路径缺失的 `geodata-mode: true`、`geo-auto-update: true`、`geodata-loader: memconservative` 与 `geo-update-interval: 24`。
- **精简 Fake-IP 过滤与保护 Sniffer**：`fake-ip-filter` 新增 `geosite:connectivity-check` 及局域网/连通性检测项，清理已停服和冗余条目；`sniffer` 新增 `force-dns-mapping: true` 与 `skip-domain: ["Mijia Cloud", "+.push.apple.com"]`。
- **存量自动升级**：保留 v2.12 之前（V1）与 v2.13–v2.16（V2）未改动默认配置的自动迁移基线，自定义配置不受影响。

### 默认规则顺序与规则集优化

- **规则优先级修正**：默认顺序调整为 `私有网络 → 自定义规则 → 广告拦截 → 国内域名 → 具体海外服务（GitHub / 主机游戏位于微软前，Apple TV+ 位于苹果前）→ 云服务 → 非中国域名 → 国内 IP → 兜底`。自定义规则可直接覆盖广告误杀，云服务（含 `cloudflare-ip`）与微软规则不再抢占具体业务组。
- **AI 规则集更新**：`🤖 AI 服务` 默认规则集升级为上游规范名 `geosite/category-ai-!cn.mrs`（同时兼容归一化旧规则键 `module:ai:category-ai-chat-!cn`），规则库索引补充 `category-ai-!cn` 与 `connectivity-check`。
- **规则集镜像快捷切换**：高级模式「规则集 URL」新增镜像一键切换（jsDelivr Cloudflare / Fastly / Gcore 镜像及 GitHub 原始地址），同时修正了国内规则与 `cn-ip no-resolve` 的过时提示文案。

升级提示：执行 `docker compose pull && docker compose up -d` 即可，数据不受影响；客户端更新一次订阅即可应用新默认配置（未自定义过基础/DNS 配置的存量订阅会自动升级）。

## English

### Default DNS, Sniffer, and Geo Improvements

- **Eliminate bootstrap DNS poisoning**: overseas `nameserver` now defaults to IP-based DoH (`https://1.1.1.1/dns-query`, `https://8.8.8.8/dns-query`), bypassing domestic `default-nameserver` lookups for overseas DoH hostnames.
- **Aligned private & China DNS policies**: `nameserver-policy` splits `geosite:private` to `system` and aligns domestic resolution with `geolocation-cn`, `cn`, and China-only `@cn` lists (Apple, Microsoft, Google, Steam, games, Amazon); `direct-nameserver-follow-policy: true` is now enabled so custom intranet DNS policies work on direct traffic.
- **Better defaults & Geo auto-updates**: enabled `cache-algorithm: arc`, `use-system-hosts: true`, `profile.store-fake-ip: true`, and restored `geodata-mode: true`, `geo-auto-update: true`, `geodata-loader: memconservative`, and `geo-update-interval: 24` in the default base YAML.
- **Cleaner Fake-IP filter & Sniffer safeguards**: added `geosite:connectivity-check` and LAN/connectivity entries to `fake-ip-filter` while pruning defunct entries; added `force-dns-mapping: true` and `skip-domain: ["Mijia Cloud", "+.push.apple.com"]` to `sniffer`.
- **Smooth upgrades**: untouched pre-2.13 (V1) and 2.13–2.16 (V2) default configs upgrade automatically without touching customized configs.

### Rule Order, AI Ruleset, and Mirror Switcher

- **Fixed rule precedence**: default order is now `private → custom rules → ads → China domains → specific overseas services (GitHub / console gaming ahead of Microsoft, Apple TV+ ahead of Apple) → cloud → non-China → China IP → final`, allowing custom rules to whitelist ad false positives and preventing cloud/Microsoft rules from shadowing specific services.
- **Updated AI ruleset**: `🤖 AI 服务` now uses canonical `geosite/category-ai-!cn.mrs` (with backward-compatible normalization for `module:ai:category-ai-chat-!cn`), and the rule database index adds `category-ai-!cn` and `connectivity-check`.
- **Mirror presets & updated help text**: Advanced Mode now offers one-click switching between jsDelivr mirrors (Cloudflare / Fastly / Gcore) and GitHub raw URLs, and outdated UI help text for `geosite/cn.mrs` and `cn-ip no-resolve` has been corrected.

Upgrade note: run `docker compose pull && docker compose up -d`; your data is unaffected. Refresh the subscription in your client to pick up the updated defaults (untouched saved default DNS/base configs upgrade automatically).

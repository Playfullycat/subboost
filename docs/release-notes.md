# SubBoost v2.18.0

基于上游 [SubBoost/subboost](https://github.com/SubBoost/subboost) v2.11.0 的分支版本。

## 中文

### 默认 DNS 与 Geo 下载优化

- **域名型海外 DoH 配合静态 hosts 引导。** 默认海外 `nameserver` 改为 `https://dns.cloudflare.com/dns-query` 与 `https://dns.google/dns-query`，并在顶层配置 `hosts` 映射与 `dns.use-hosts: true`。该组合跳过国内 `default-nameserver` 引导解析，同时在精简版或标准版将兜底分组改为 `DIRECT` 时，海外 DoH 仍能按域名命中 `geolocation-!cn` 走代理。
- **移除默认 `google@cn` 直连。** 默认 `cn` 分组与 `DEFAULT_CN_DNS_POLICY_KEY` 不再内置 `google@cn`，避免 `www.gstatic.com`、`ssl.gstatic.com`、`fonts.gstatic.com` 与 `recaptcha.net` 走直连并与谷歌主站出口分裂。需要直连时仍可在中国相关子规则集中手动开启。
- **Geo 镜像同步与减负。** `geox-url` 现根据用户选定的 `ruleProviderBaseUrl` 镜像自动派生，不再固定写死 `testingcf.jsdelivr.net`。同时移除了无收益的 `geodata-mode: true`，保留 `geo-auto-update: true` 与 `geodata-loader: memconservative`，减少约 9 MB 的 GeoIP 下载体积与解析内存峰值。
- **存量自动升级。** 未自定义过的 v2.17.0 默认 DNS 与基础配置 YAML 会通过 V3 基线自动升级，并兼容旧模板中的 `module:cn:google@cn` 与 `module:social-other:tiktok` 规则编辑键。

### 分流分组、模板与规则库分类优化

- **分组分类调整与独立 TikTok 分组。** 代理组新增独立的 `AI 服务` 分类收纳 `ai` 与 `gemini`，将 `youtube` 归入 `流媒体`，补充 `欧美流媒体` 对 Spotify 和 Twitch 的说明，并将封锁香港 IP 的 `tiktok` 从 `其他社交` 拆为独立分组。`standard` 模板默认新增 `tiktok` 与 `netflix`。
- **规则计数对齐与文案修正。** 模板列表与国内服务卡片现将默认开启的 `geosite/cn.mrs` 计入规则数，去掉过时的 `"实验性"` 徽章，并修正了 `Gemini 分流说明`。
- **三层规则索引与分类快捷筛选。** 规则搜索自动合并内置预设模块规则并按命名规律归类远程规则，清理失效的 `github@ads` 与倒置的 `@!cn` 分类，补齐 `cursor`、`deepseek`、`xai`、`huggingface`、`apple-music`、`tailscale`、`okx`、`bybit` 等现代规则中文索引，并在规则库搜索栏下方提供分类快捷筛选芯片。

升级步骤：运行 `docker compose pull && docker compose up -d`，数据不受影响。客户端刷新一次订阅即可应用新默认配置。

## English

### Default DNS and Geo downloads

- **Domain-based overseas DoH with static hosts bootstrap.** Overseas `nameserver` now defaults to `https://dns.cloudflare.com/dns-query` and `https://dns.google/dns-query`, backed by top-level static `hosts` entries and `dns.use-hosts: true`. Lookups skip domestic `default-nameserver` bootstrap queries and stay proxied via `geolocation-!cn` even when `final` is switched to `DIRECT` in minimal or standard templates.
- **Removed default `google@cn` direct routing.** `google@cn` is no longer included in the default `cn` group or `DEFAULT_CN_DNS_POLICY_KEY`, preventing `gstatic.com` assets and `recaptcha.net` from splitting onto direct connections. Users who want `google@cn` can still add it from the China candidate list.
- **Synced Geo mirrors and lower memory overhead.** `geox-url` now derives its release mirror from the selected `ruleProviderBaseUrl` instead of hardcoding `testingcf.jsdelivr.net`. Default configs drop `geodata-mode: true` while keeping `geo-auto-update: true` and `geodata-loader: memconservative`, cutting about 9 MB from GeoIP downloads.
- **Automatic legacy migration.** Untouched v2.17.0 default DNS and base YAML configs upgrade automatically through the V3 baseline, and saved templates with `module:cn:google@cn` or `module:social-other:tiktok` keys remain valid.

### Proxy group categories, templates, and rule search

- **Cleaner categories and dedicated TikTok group.** Proxy groups add a dedicated `AI 服务` category for `ai` and `gemini`, move `youtube` into `流媒体`, list Spotify and Twitch in `欧美流媒体`, and split `tiktok` out of `其他社交` into its own group. The `standard` template now enables `tiktok` and `netflix`.
- **Accurate rule counts and updated guidance.** Template summaries and the `cn` group card now count default-enabled `geosite/cn.mrs`, remove its stale experimental badge, and clarify Gemini routing behavior under `category-ai-!cn`.
- **Three-tier rule indexing and category filter chips.** Rule search merges builtin preset rules, classifies remote rules by naming conventions, removes dead `github@ads`, fixes `@!cn` categories, adds modern Chinese aliases (`cursor`, `deepseek`, `xai`, `huggingface`, `apple-music`, `tailscale`, `okx`, `bybit`), and adds quick category filter chips below the rule library search input.

Upgrade steps: run `docker compose pull && docker compose up -d`. Refresh your subscription once in your client to apply the updated defaults.
